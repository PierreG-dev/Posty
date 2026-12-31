import { logger } from "@/modules/shared/logger";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { recordConnectionCheck } from "@/modules/mailing/repositories/connection-checks-repo";
import { twentyFromEnv } from "@/modules/mailing/twenty";
import type { ConnectionKind } from "@/modules/mailing/domain/setup";
import { verifySmtp } from "./smtp";
import { probeImap } from "./imap";

// Boutons « Tester » des réglages. Testent la configuration ENREGISTRÉE
// (Mongo + repli .env), pas les champs en cours d'édition. Le résultat est
// mémorisé (« testé le … », checklist de démarrage).

export type ConnectionTestResult = { ok: true; detail: string } | { ok: false; error: string };

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function remember(kind: ConnectionKind, r: ConnectionTestResult): Promise<ConnectionTestResult> {
  try {
    await recordConnectionCheck(kind, r.ok, r.ok ? r.detail : r.error);
  } catch (err) {
    logger.warn("mailing.connection_check.record_failed", { kind, error: errMsg(err) });
  }
  return r;
}

export async function testSmtpConnection(): Promise<ConnectionTestResult> {
  return remember("smtp", await runSmtp());
}

export async function testImapConnection(): Promise<ConnectionTestResult> {
  return remember("imap", await runImap());
}

export async function testTwentyConnection(): Promise<ConnectionTestResult & { status?: number }> {
  const client = twentyFromEnv();
  if (!client) return { ok: false, error: "TWENTY_API_URL ou TWENTY_API_KEY manquant dans .env", status: 503 };
  let r: ConnectionTestResult;
  try {
    const p = await client.ping();
    r = p.ok ? { ok: true, detail: "Connexion Twenty OK." } : { ok: false, error: p.error };
  } catch (err) {
    r = { ok: false, error: errMsg(err) };
  }
  return remember("twenty", r);
}

async function runSmtp(): Promise<ConnectionTestResult> {
  const s = await getMailSettings();
  try {
    await verifySmtp(s);
    return { ok: true, detail: `Connexion et authentification OK sur ${s.smtp.host}:${s.smtp.port}.` };
  } catch (err) {
    return { ok: false, error: errMsg(err) };
  }
}

async function runImap(): Promise<ConnectionTestResult> {
  const s = await getMailSettings();
  try {
    const r = await probeImap(s);
    const base = `Connexion OK sur ${s.imap.host}:${s.imap.port} — ${r.folders.length} dossiers.`;
    if (r.missing.length === 0) return { ok: true, detail: base };
    // Le dossier d'archive est créé automatiquement au 1er envoi ; INBOX/spam
    // mal nommés, eux, ne seront jamais inspectés.
    return {
      ok: true,
      detail: `${base} Introuvable(s) : ${r.missing.join(", ")}. Dossiers disponibles : ${r.folders.slice(0, 15).join(", ")}${r.folders.length > 15 ? "…" : ""}`,
    };
  } catch (err) {
    return { ok: false, error: errMsg(err) };
  }
}
