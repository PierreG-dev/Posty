import { describe, it, expect } from "vitest";
import { setupSteps } from "@/modules/mailing/domain/setup";
import { parseSettingsTab, SETTINGS_TABS } from "@/modules/mailing/domain/settings-tabs";

describe("checklist « Pour démarrer »", () => {
  const ok = { ok: true, at: new Date(), detail: "" };
  it("tout fait → toutes les étapes cochées", () => {
    const steps = setupSteps({ checks: { smtp: ok, imap: ok, twenty: ok }, signatureEnabled: true, testMailSent: true, dryRun: false });
    expect(steps.every((s) => s.done)).toBe(true);
  });
  it("test en échec ou jamais fait, simulation active → étapes ouvertes, avec un lien", () => {
    const steps = setupSteps({ checks: { smtp: { ...ok, ok: false } }, signatureEnabled: false, testMailSent: false, dryRun: true });
    expect(steps.filter((s) => !s.done).map((s) => s.id)).toEqual(["smtp", "imap", "twenty", "signature", "test", "live"]);
    expect(steps.find((s) => s.id === "imap")?.href).toBe("/mailing/settings?onglet=imap");
  });
});

describe("onglets des réglages (?onglet=)", () => {
  it("valeur connue conservée, sinon « mode »", () => {
    for (const t of SETTINGS_TABS) expect(parseSettingsTab(t)).toBe(t);
    expect(parseSettingsTab("x")).toBe("mode");
    expect(parseSettingsTab(undefined)).toBe("mode");
  });
});
