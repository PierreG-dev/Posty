import { describe, it, expect } from "vitest";
import { contactStatus, lastMailLabel, softBounceNote, type ContactStatusInput } from "@/modules/mailing/domain/contact-status";
import { contactsHref, parseContactFilters } from "@/modules/mailing/domain/contact-filters";

const base: ContactStatusInput = {
  status: "PROSPECT",
  isAutoHandled: true,
  followupCount: 0,
  nextFollowupAt: null,
  meta: null,
  queued: null,
};
const meta = (m: Partial<NonNullable<ContactStatusInput["meta"]>>) => ({
  paused: false,
  pausedReason: null,
  pausedAt: null,
  bounce: null,
  lastReply: null,
  ...m,
});

describe("contactStatus — une phrase, ce qui bloque d'abord", () => {
  it("adresse invalide prime sur tout", () => {
    const s = contactStatus({ ...base, queued: "Relance 1", meta: meta({ bounce: { kind: "hard", count: 1, lastAt: new Date(), lastCode: "550" } }) });
    expect(s).toMatchObject({ text: "Adresse invalide", tone: "failed" });
  });

  it("a répondu, avec la date de la réponse (Paris)", () => {
    const at = new Date("2027-01-05T09:00:00Z");
    const s = contactStatus({ ...base, meta: meta({ paused: true, pausedReason: "reply", lastReply: { from: "", subject: "", snippet: "", at } }) });
    expect(s.text).toBe("A répondu le 05/01");
  });

  it("suspendu à la main, client, partenaire", () => {
    expect(contactStatus({ ...base, meta: meta({ paused: true, pausedReason: "manual" }) }).text).toBe("Suspendu à la main");
    expect(contactStatus({ ...base, status: "CLIENT" }).text).toBe("Client");
    expect(contactStatus({ ...base, status: "PARTENAIRE" }).text).toContain("Partenaire");
  });

  it("mail programmé, puis suivi manuel, puis séquence terminée", () => {
    expect(contactStatus({ ...base, queued: "Relance 1" }).text).toBe("Relance 1 programmé");
    expect(contactStatus({ ...base, isAutoHandled: false }).text).toContain("Suivi manuel");
    expect(contactStatus({ ...base, followupCount: 3 }).text).toContain("terminée");
  });

  it("prochaine relance datée, sinon « à programmer »", () => {
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
    expect(contactStatus({ ...base, followupCount: 1, nextFollowupAt: future }).text).toMatch(/^Relance 1 prévu à partir du \d\d\/\d\d$/);
    expect(contactStatus({ ...base }).text).toBe("Premier mail à programmer (vérification de 6:00)");
  });

  it("dernier mail et rejets temporaires", () => {
    expect(lastMailLabel({ followupCount: 2, lastContactedAt: "2027-01-02T10:00:00Z" })).toBe("02/01 · Relance 1");
    expect(lastMailLabel({ followupCount: 0, lastContactedAt: null })).toBeNull();
    expect(softBounceNote({ bounce: { kind: "soft", count: 2, lastAt: new Date(), lastCode: "452" } })).toBe("2 rejets temporaires");
  });
});

describe("Contacts — fiche dans l'URL", () => {
  it("?fiche= aller-retour", () => {
    const f = parseContactFilters({ q: "ifsi", fiche: "abc" });
    expect(contactsHref(f)).toBe("/mailing/contacts?q=ifsi&fiche=abc");
    expect(contactsHref(parseContactFilters({}))).toBe("/mailing/contacts");
  });
});
