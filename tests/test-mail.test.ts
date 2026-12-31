import { describe, it, expect, beforeEach, vi } from "vitest";

process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";

// ─── État des mocks ─────────────────────────────────────────────────────────

let settings: any;
let inserted: any[] = [];
let logs: any[] = [];
let metaGreeting: string | null = null;
const getMeta = vi.fn(async (_id: string) => (metaGreeting ? { greeting: metaGreeting, paused: true } : null));

vi.mock("@/modules/mailing/repositories/mail-settings-repo", () => ({
  getMailSettings: vi.fn(async () => settings),
}));
vi.mock("@/modules/mailing/repositories/mail-templates-repo", () => ({
  getTemplateByStep: vi.fn(async (step: number) => ({
    _id: `t${step}`,
    step,
    subject: `Sujet step ${step}`,
    body: `{{GREETING}}\n\nCorps du step ${step}.`,
    blockIds: [],
    updatedAt: new Date(),
  })),
}));
vi.mock("@/modules/mailing/repositories/mail-blocks-repo", () => ({
  listBlocksByIds: vi.fn(async () => []),
}));
vi.mock("@/modules/mailing/repositories/campaigns-repo", () => ({
  getCampaign: vi.fn(async (id: string) =>
    id === "K1" ? { _id: "K1", subject: "Sujet campagne", body: "Corps campagne.", blockIds: [] } : null,
  ),
  refreshCampaignStats: vi.fn(async () => null),
}));
vi.mock("@/modules/mailing/repositories/company-meta-repo", () => ({
  getMeta,
  setGeneratedGreeting: vi.fn(),
}));
vi.mock("@/modules/mailing/repositories/mail-queue-repo", () => ({
  insertTestEntry: vi.fn(async (input: any) => {
    const e = { ...input, _id: `q${inserted.length + 1}`, status: "sending", test: true, attempts: 0, lastError: null, messageId: null, cancelReason: null, createdAt: new Date(), updatedAt: new Date(), sentAt: null };
    inserted.push(e);
    return { ...e };
  }),
  getQueueEntry: vi.fn(async (id: string) => inserted.find((e) => e._id === id) ?? null),
  markSent: vi.fn(async (id: string, info: any) => {
    const e = inserted.find((x) => x._id === id);
    if (e) Object.assign(e, { status: "sent", messageId: info.messageId });
  }),
  markFailed: vi.fn(async (id: string, err: string) => {
    const e = inserted.find((x) => x._id === id);
    if (e) Object.assign(e, { status: "failed", lastError: err });
  }),
  markCancelled: vi.fn(),
}));
vi.mock("@/modules/mailing/repositories/mail-log-repo", () => ({
  logSent: vi.fn(async (input: any) => {
    const l = { ...input, _id: `l${logs.length + 1}`, imapArchived: false };
    logs.push(l);
    return l;
  }),
  markLogImapArchived: vi.fn(async (id: string, v: boolean) => {
    const l = logs.find((x) => x._id === id);
    if (l) l.imapArchived = v;
  }),
  findLogByQueueId: vi.fn(async (qid: string) => logs.find((l) => l.queueId === qid) ?? null),
}));
vi.mock("@/modules/shared/pushover/notify", () => ({ notify: vi.fn(async () => undefined) }));

const COMPANY = {
  id: "cA",
  name: "Acme",
  status: "PROSPECT",
  isAutoHandled: true,
  toContact: false,
  followupCount: 1,
  lastContactedAt: null,
  nextFollowupAt: null,
  lastMessageId: "<prev@acme>",
  messageReferences: "<prev@acme>",
  contactEmail: { primaryEmail: "vrai-prospect@acme.io" },
};

function twentyMock() {
  return {
    getCompany: vi.fn(async (id: string) => (id === "cA" ? { ...COMPANY } : null)),
    patchCompany: vi.fn(async () => undefined),
    listCompanies: vi.fn(),
    ping: vi.fn(),
  } as any;
}

function baseSettings(over: any = {}) {
  return {
    dryRun: false,
    smtp: { host: "smtp.local", port: 587, secure: false, user: "u", pass: "p", from: "me@x.fr" },
    imap: { host: "", port: 993, user: "", pass: "", archiveFolder: "Posty", inboxFolder: "INBOX", spamFolder: "Spam" },
    signature: { enabled: true, html: "<b>Pierre</b>", text: "" },
    bccLogs: null,
    ...over,
  };
}

beforeEach(() => {
  settings = baseSettings();
  inserted = [];
  logs = [];
  metaGreeting = null;
  vi.clearAllMocks();
});

describe("sendTestMail — pipeline réel, destinataire de test", () => {
  it("step 1 pour un contact : rendu, file test, SMTP vers l'adresse de test, log test, aucun PATCH", async () => {
    metaGreeting = "Bonjour l'équipe d'Acme,";
    const twenty = twentyMock();
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "<test@x.fr>" })) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "sequence", step: 1 }, companyId: "cA", greeting: null, to: "moi@test.fr", subjectPrefix: true, respectDryRun: false },
      { twenty, smtp, imap: null },
    );
    if (!r.ok) throw new Error(r.message);

    expect(r.status).toBe("sent");
    expect(r.preview.greetingSource).toBe("cache");
    expect(inserted[0]).toMatchObject({
      companyId: "cA",
      kind: "sequence",
      sequenceStep: 1,
      subject: "[TEST] Sujet step 1",
      snapshot: { email: "moi@test.fr", name: "Acme" },
      threading: { inReplyTo: "<prev@acme>" },
    });
    const sent = smtp.send.mock.calls[0]![0];
    expect(sent.to).toBe("moi@test.fr");
    expect(sent.headers["In-Reply-To"]).toBe("<prev@acme>");
    expect(sent.html).toContain("<b>Pierre</b>"); // signature appliquée comme en prod
    expect(sent.text).toContain("Bonjour l'équipe d'Acme,\n\nCorps du step 1.");
    expect(logs[0]).toMatchObject({ test: true, dryRun: false, toEmail: "moi@test.fr" });
    expect(twenty.patchCompany).not.toHaveBeenCalled();
    // Le contact est en pause, mais un test ne re-vérifie pas pause/bounce
    // (getMeta n'est appelé que pour la salutation).
    expect(getMeta).toHaveBeenCalledTimes(1);
  });

  it("dryRun actif + respectDryRun=false → envoi réel (log dryRun=false)", async () => {
    settings = baseSettings({ dryRun: true });
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "<r@x>" })) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "sequence", step: 0 }, companyId: null, greeting: null, to: "moi@test.fr", subjectPrefix: false, respectDryRun: false },
      { smtp, imap: null, twenty: null },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.preview.willSendForReal).toBe(true);
    expect(r.preview.subject).toBe("Sujet step 0");
    expect(logs[0].dryRun).toBe(false);
  });

  it("dryRun + respectDryRun=true → journalisé en dryRun", async () => {
    settings = baseSettings({ dryRun: true });
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "dry-1@posty.local" })) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "sequence", step: 0 }, companyId: null, greeting: null, to: "moi@test.fr", subjectPrefix: true, respectDryRun: true },
      { smtp, imap: null, twenty: null },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.preview.willSendForReal).toBe(false);
    expect(logs[0].dryRun).toBe(true);
  });

  it("salutation absente du cache → générée à la volée, JAMAIS persistée", async () => {
    const generate = vi.fn(async () => "Bonjour l'équipe d'Acme (IA),");
    const { buildTestMail } = await import("@/modules/mailing/services/test-mail");
    const { setGeneratedGreeting } = await import("@/modules/mailing/repositories/company-meta-repo");
    const r = await buildTestMail(
      { source: { kind: "sequence", step: 0 }, companyId: "cA", greeting: null, to: "moi@test.fr", subjectPrefix: true, respectDryRun: false },
      { twenty: twentyMock(), generate },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.greetingSource).toBe("generated");
    expect(r.body.startsWith("Bonjour l'équipe d'Acme (IA),")).toBe(true);
    expect(setGeneratedGreeting).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(0); // aperçu : aucune écriture
  });

  it("campagne + salutation imposée → rendu campagne, priorité 3, nouveau fil", async () => {
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "<k@x>" })) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "campaign", campaignId: "K1" }, companyId: null, greeting: "Bonjour Pierre,", to: "moi@test.fr", subjectPrefix: true, respectDryRun: false },
      { smtp, imap: null, twenty: null },
    );
    if (!r.ok) throw new Error(r.message);
    expect(inserted[0]).toMatchObject({ kind: "campaign", campaignId: "K1", priority: 3, threading: null });
    expect(inserted[0].body).toBe("Bonjour Pierre,\n\nCorps campagne.");
    expect(r.preview.greetingSource).toBe("override");
  });

  it("échec SMTP → status failed, erreur remontée, pas de log", async () => {
    const smtp = { send: vi.fn(async () => { throw new Error("535 auth"); }) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "sequence", step: 0 }, companyId: null, greeting: null, to: "moi@test.fr", subjectPrefix: true, respectDryRun: false },
      { smtp, imap: null, twenty: null },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.status).toBe("failed");
    expect(r.lastError).toContain("535 auth");
    expect(r.log).toBeNull();
  });

  it("campagne introuvable → erreur explicite, rien d'écrit", async () => {
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await sendTestMail(
      { source: { kind: "campaign", campaignId: "nope" }, companyId: null, greeting: null, to: "moi@test.fr", subjectPrefix: true, respectDryRun: false },
      { imap: null, twenty: null },
    );
    expect(r.ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });
  it("aperçu de l'éditeur : rend le BROUILLON, pas le template enregistré", async () => {
    const { buildTestMail } = await import("@/modules/mailing/services/test-mail");
    const r = await buildTestMail(
      {
        source: { kind: "sequence", step: 1 },
        companyId: null,
        greeting: "Bonjour Madame Martin,",
        subjectPrefix: false,
        respectDryRun: false,
        draftTemplate: { subject: "Brouillon", body: "{{GREETING}}\n\nTexte non enregistré.", blockIds: [] },
      },
      { twenty: null },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.subject).toBe("Brouillon");
    expect(r.body).toBe("Bonjour Madame Martin,\n\nTexte non enregistré.");
    expect(inserted).toHaveLength(0);
  });

  it("envoi de test : un brouillon éventuel est ignoré, seul le template enregistré part", async () => {
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "<d@x>" })) };
    const { sendTestMail } = await import("@/modules/mailing/services/test-mail");
    const input = {
      source: { kind: "sequence" as const, step: 0 as const },
      companyId: null,
      greeting: null,
      to: "moi@test.fr",
      subjectPrefix: false,
      respectDryRun: false,
      draftTemplate: { subject: "PIRATE", body: "pirate", blockIds: [] },
    };
    const r = await sendTestMail(input, { smtp, imap: null, twenty: null });
    if (!r.ok) throw new Error(r.message);
    expect(inserted[0].subject).toBe("Sujet step 0");
  });
});
