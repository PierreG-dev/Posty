import { describe, it, expect } from "vitest";

process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";

describe("mail settings — protection des mots de passe", () => {
  it("pass vide + host changé → refus (pas de réutilisation vers un autre serveur)", async () => {
    const { assertSameEndpoint, MailSettingsCredentialError } = await import(
      "@/modules/mailing/repositories/mail-settings-repo"
    );
    const current = { host: "smtp.ok.fr", port: 587, user: "me", pass: "secret" };
    expect(() => assertSameEndpoint("SMTP", current, { ...current, pass: "" })).not.toThrow();
    expect(() => assertSameEndpoint("SMTP", current, { ...current, host: "evil.example", pass: "" })).toThrow(
      MailSettingsCredentialError,
    );
    expect(() => assertSameEndpoint("SMTP", current, { ...current, user: "other", pass: "" })).toThrow();
    expect(() => assertSameEndpoint("SMTP", current, { ...current, port: 2525, pass: "" })).toThrow();
    // Rétrogradation TLS → clair.
    const tls = { ...current, secure: true };
    expect(() => assertSameEndpoint("SMTP", tls, { ...tls, secure: false, pass: "" })).toThrow();
    expect(() => assertSameEndpoint("SMTP", { ...current, secure: false }, { ...current, secure: true, pass: "" })).not.toThrow();
    // Rien d'enregistré : rien à protéger.
    expect(() => assertSameEndpoint("SMTP", { ...current, pass: "" }, { host: "x", pass: "" })).not.toThrow();
  });

  it("mot de passe .env réservé au host/user .env", async () => {
    const { envSecretApplies } = await import("@/modules/mailing/repositories/mail-settings-repo");
    const envCfg = { host: "smtp.ok.fr", user: "me", port: 587 };
    expect(envSecretApplies({ host: "", user: "", port: 587 }, envCfg)).toBe(true);
    expect(envSecretApplies({ host: "smtp.ok.fr", user: "me", port: 587 }, envCfg)).toBe(true);
    expect(envSecretApplies({ host: "evil.example", user: "", port: 587 }, envCfg)).toBe(false);
    expect(envSecretApplies({ host: "", user: "attacker", port: 587 }, envCfg)).toBe(false);
    expect(envSecretApplies({ host: "", user: "", port: 2525 }, envCfg)).toBe(false);
  });
});
