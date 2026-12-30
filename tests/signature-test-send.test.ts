import { describe, it, expect, vi } from "vitest";

process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";

let smtpHost = "smtp.local";
vi.mock("@/modules/mailing/repositories/mail-settings-repo", () => ({
  getMailSettings: vi.fn(async () => ({
    smtp: { host: smtpHost, port: 587, secure: false, user: "u", pass: "p", from: "me@x.fr" },
  })),
}));

const SIG = { enabled: false, html: "<b>Pierre</b>", text: "" };

describe("sendSignatureTest", () => {
  it("envoie text + html même si la signature est désactivée dans l'éditeur", async () => {
    const smtp = { send: vi.fn(async (_i: any) => ({ messageId: "<t@x>" })) };
    const { sendSignatureTest } = await import("@/modules/mailing/services/signature-test");
    const r = await sendSignatureTest({ to: "moi@y.fr", signature: SIG }, { smtp });
    expect(r).toMatchObject({ ok: true, to: "moi@y.fr", html: true });
    const input = smtp.send.mock.calls[0]![0];
    expect(input.from).toBe("me@x.fr");
    expect(input.html).toContain("<b>Pierre</b>");
    expect(input.text).toContain("-- \nPierre");
  });

  it("erreur SMTP → ok:false avec le message", async () => {
    const smtp = { send: vi.fn(async () => { throw new Error("535 auth failed"); }) };
    const { sendSignatureTest } = await import("@/modules/mailing/services/signature-test");
    const r = await sendSignatureTest({ to: "moi@y.fr", signature: SIG }, { smtp });
    expect(r).toEqual({ ok: false, error: "535 auth failed" });
  });

  it("SMTP non configuré → ok:false sans tentative", async () => {
    smtpHost = "";
    const { sendSignatureTest } = await import("@/modules/mailing/services/signature-test");
    const r = await sendSignatureTest({ to: "moi@y.fr", signature: SIG });
    expect(r.ok).toBe(false);
    smtpHost = "smtp.local";
  });
});
