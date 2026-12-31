import { connectDb } from "@/modules/shared/db/mongoose";
import { env } from "@/modules/shared/env";
import {
  mailSettingsInputSchema,
  type MailSettings,
  type MailSettingsInput,
} from "@/modules/mailing/domain/mail-settings";
import { MailSettingsModel, MAIL_SETTINGS_ID, type MailSettingsDoc } from "./mail-settings-model";

function toDomain(doc: MailSettingsDoc): MailSettings {
  return {
    _id: "singleton",
    sendDays: doc.sendDays.map((d) => ({
      dayOfWeek: (d.dayOfWeek ?? 1) as number,
      time: (d.time ?? "00:00") as string,
    })),
    dailyCap: doc.dailyCap,
    // Les singletons antérieurs aux périodes sans envoi n'ont pas le champ.
    blackouts: ((doc as { blackouts?: Array<{ from?: string | null; to?: string | null; label?: string | null }> }).blackouts ?? [])
      .filter((b) => b.from && b.to)
      .map((b) => ({ from: b.from ?? "", to: b.to ?? "", label: b.label ?? "" })),
    jitter: {
      minSeconds: (doc.jitter.minSeconds ?? 45) as number,
      maxSeconds: (doc.jitter.maxSeconds ?? 180) as number,
    },
    sequence: {
      // Truncate à 2 : les singletons persistés avant le passage à length(2)
      // avaient [0→1, 1→2, 2→FIN]. Le 3ᵉ élément était mort — on l'ignore
      // silencieusement à la lecture pour ne pas casser la validation zod.
      delays: (doc.sequence.delays ?? []).slice(0, 2).map((n) => (n ?? 0) as number),
      clientRelanceDays: doc.sequence.clientRelanceDays,
    },
    smtp: {
      host: doc.smtp.host,
      port: doc.smtp.port,
      secure: doc.smtp.secure,
      user: doc.smtp.user,
      pass: doc.smtp.pass,
      from: doc.smtp.from,
    },
    imap: {
      host: doc.imap.host,
      port: doc.imap.port,
      user: doc.imap.user,
      pass: doc.imap.pass,
      archiveFolder: doc.imap.archiveFolder,
      inboxFolder: (doc.imap as { inboxFolder?: string }).inboxFolder ?? "INBOX",
      spamFolder: (doc.imap as { spamFolder?: string }).spamFolder ?? "Spam",
    },
    twenty: { apiUrl: doc.twenty.apiUrl },
    greeting: {
      model: doc.greeting.model,
      temperature: doc.greeting.temperature,
      maxTokens: doc.greeting.maxTokens,
      systemPrompt: doc.greeting.systemPrompt,
    },
    // Les singletons antérieurs à la signature n'ont pas le sous-doc.
    signature: {
      enabled: doc.signature?.enabled ?? false,
      html: doc.signature?.html ?? "",
      text: doc.signature?.text ?? "",
    },
    bccLogs: doc.bccLogs ?? null,
    paused: doc.paused,
    dryRun: doc.dryRun,
    updatedAt: (doc as MailSettingsDoc & { updatedAt: Date }).updatedAt,
  };
}

export async function getMailSettings(): Promise<MailSettings> {
  await connectDb();
  const existing = await MailSettingsModel.findById(MAIL_SETTINGS_ID).lean<MailSettingsDoc>();
  const settings = existing
    ? toDomain(existing)
    : toDomain((await MailSettingsModel.create({ _id: MAIL_SETTINGS_ID })).toObject() as MailSettingsDoc);
  return applyEnvFallbacks(settings);
}

// Mongo est autoritaire ; le .env sert de valeur de repli quand un champ
// SMTP/IMAP est resté vide en base. Ça permet de bootstrapper la config
// depuis le .env sans passer par /mailing/settings, tout en laissant
// n'importe quelle valeur saisie dans l'UI reprendre la main.
// N'est appliqué qu'à la lecture (getMailSettings), jamais à l'écriture,
// pour ne pas persister les valeurs env dans Mongo.
/**
 * Le mot de passe .env n'est utilisé que pour le serveur/compte .env : si la
 * base pointe vers un autre host ou un autre user, on ne lui envoie PAS
 * SMTP_PASS / IMAP_PASS (sinon changer le host suffirait à exfiltrer le
 * secret au premier login SMTP).
 */
export function envSecretApplies(
  db: { host: string; user: string; port: number },
  envCfg: { host?: string; user?: string; port: number },
): boolean {
  const hostOk = !db.host || db.host === (envCfg.host ?? "");
  const userOk = !db.user || db.user === (envCfg.user ?? "");
  const portOk = db.port === envCfg.port;
  return hostOk && userOk && portOk;
}

// Mongo persiste toujours le port par défaut du schéma : une valeur égale au
// défaut est traitée comme « non saisie », sinon SMTP_PORT / IMAP_PORT du
// .env ne pourrait jamais s'appliquer.
const SMTP_DEFAULT_PORT = 587;
const IMAP_DEFAULT_PORT = 993;

function effectivePort(dbPort: number, envPort: number | undefined, def: number): number {
  if (dbPort && dbPort !== def) return dbPort;
  return envPort ?? def;
}

function applyEnvFallbacks(settings: MailSettings): MailSettings {
  const e = env();
  const smtpPort = effectivePort(settings.smtp.port, e.SMTP_PORT, SMTP_DEFAULT_PORT);
  const imapPort = effectivePort(settings.imap.port, e.IMAP_PORT, IMAP_DEFAULT_PORT);
  const smtpEnvPass = envSecretApplies(
    { ...settings.smtp, port: smtpPort },
    { host: e.SMTP_HOST, user: e.SMTP_USER, port: e.SMTP_PORT ?? SMTP_DEFAULT_PORT },
  )
    ? e.SMTP_PASS
    : undefined;
  const imapEnvPass = envSecretApplies(
    { ...settings.imap, port: imapPort },
    { host: e.IMAP_HOST, user: e.IMAP_USER, port: e.IMAP_PORT ?? IMAP_DEFAULT_PORT },
  )
    ? e.IMAP_PASS
    : undefined;
  return {
    ...settings,
    smtp: {
      host: settings.smtp.host || e.SMTP_HOST || "",
      port: smtpPort,
      // Booléen : "vide" = false (défaut du schéma Mongo). Si l'env dit true
      // et que Mongo est resté au défaut, env gagne — même logique que port.
      secure: settings.smtp.secure || e.SMTP_SECURE || false,
      user: settings.smtp.user || e.SMTP_USER || "",
      pass: settings.smtp.pass || smtpEnvPass || "",
      from: settings.smtp.from || e.SMTP_FROM || "",
    },
    imap: {
      host: settings.imap.host || e.IMAP_HOST || "",
      port: imapPort,
      user: settings.imap.user || e.IMAP_USER || "",
      pass: settings.imap.pass || imapEnvPass || "",
      archiveFolder: settings.imap.archiveFolder || e.IMAP_ARCHIVE_FOLDER,
      inboxFolder: settings.imap.inboxFolder,
      spamFolder: settings.imap.spamFolder,
    },
  };
}

export async function updateMailSettings(patch: Partial<MailSettingsInput>): Promise<MailSettings> {
  await connectDb();
  // Validation partielle : on ne re-valide que les champs présents.
  const parsed = mailSettingsInputSchema.partial().safeParse(patch);
  if (!parsed.success) {
    throw new Error(`MailSettings invalide : ${parsed.error.issues.map((i) => i.message).join(", ")}`);
  }
  // B8 — l'UI ne reçoit jamais les mots de passe : un `pass` vide signifie
  // « inchangé ». On reprend la valeur en base avant d'écraser le sous-doc,
  // MAIS seulement si le serveur et le compte n'ont pas changé : sinon le
  // mot de passe enregistré partirait vers un host arbitraire.
  const data = { ...parsed.data };
  if (data.smtp || data.imap) {
    const current = await MailSettingsModel.findById(MAIL_SETTINGS_ID).lean<MailSettingsDoc>();
    if (data.smtp && !data.smtp.pass) {
      assertSameEndpoint("SMTP", current?.smtp, data.smtp);
      data.smtp = { ...data.smtp, pass: current?.smtp?.pass ?? "" };
    }
    if (data.imap && !data.imap.pass) {
      assertSameEndpoint("IMAP", current?.imap, data.imap);
      data.imap = { ...data.imap, pass: current?.imap?.pass ?? "" };
    }
  }
  const doc = await MailSettingsModel.findByIdAndUpdate(
    MAIL_SETTINGS_ID,
    { $set: data },
    { new: true, upsert: true },
  ).lean<MailSettingsDoc>();
  if (!doc) throw new Error("MailSettings introuvable après upsert");
  return toDomain(doc);
}

export class MailSettingsCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailSettingsCredentialError";
  }
}

interface Endpoint {
  host?: string | null;
  port?: number | null;
  user?: string | null;
  pass?: string | null;
  secure?: boolean | null;
}

/** Host/port/user modifiés sans nouveau mot de passe → refus explicite. */
export function assertSameEndpoint(label: string, current: Endpoint | undefined, next: Endpoint): void {
  if (!current?.pass) return; // rien d'enregistré à protéger
  const changed =
    (current.host ?? "") !== (next.host ?? "") ||
    (current.user ?? "") !== (next.user ?? "") ||
    Number(current.port ?? 0) !== Number(next.port ?? 0) ||
    // Rétrogradation TLS → clair : même exigence qu'un changement de serveur.
    (current.secure === true && next.secure === false);
  if (changed) {
    throw new MailSettingsCredentialError(
      `${label} : serveur, port ou utilisateur modifié — ressaisis le mot de passe.`,
    );
  }
}

export type SecretSource = "db" | "env" | "none";

/**
 * Vue des réglages destinée au navigateur (B8) :
 *  - valeurs Mongo BRUTES (sans repli .env) : sinon l'éditeur renvoyait les
 *    valeurs .env au PUT et les persistait en base ;
 *  - mots de passe vidés, remplacés par leur provenance ;
 *  - `envHints` : valeurs .env non secrètes à afficher en placeholder.
 */
export interface MailSettingsForUi extends MailSettings {
  secrets: { smtpPass: SecretSource; imapPass: SecretSource };
  envHints: {
    smtp: { host?: string; port?: number; user?: string; from?: string };
    imap: { host?: string; port?: number; user?: string };
  };
}

export async function getMailSettingsForUi(): Promise<MailSettingsForUi> {
  await connectDb();
  const existing = await MailSettingsModel.findById(MAIL_SETTINGS_ID).lean<MailSettingsDoc>();
  const raw = existing
    ? toDomain(existing)
    : toDomain((await MailSettingsModel.create({ _id: MAIL_SETTINGS_ID })).toObject() as MailSettingsDoc);
  const e = env();
  const source = (db: string, fromEnv: string | undefined): SecretSource =>
    db ? "db" : fromEnv ? "env" : "none";
  return toUiView(raw, {
    secrets: { smtpPass: source(raw.smtp.pass, e.SMTP_PASS), imapPass: source(raw.imap.pass, e.IMAP_PASS) },
    envHints: {
      smtp: { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, from: e.SMTP_FROM },
      imap: { host: e.IMAP_HOST, port: e.IMAP_PORT, user: e.IMAP_USER },
    },
  });
}

/** Retire les mots de passe d'un MailSettings (pages qui n'en ont pas besoin). */
export function redactSecrets(s: MailSettings): MailSettings {
  return { ...s, smtp: { ...s.smtp, pass: "" }, imap: { ...s.imap, pass: "" } };
}

function toUiView(
  raw: MailSettings,
  extra: Pick<MailSettingsForUi, "secrets" | "envHints">,
): MailSettingsForUi {
  return { ...redactSecrets(raw), ...extra };
}
