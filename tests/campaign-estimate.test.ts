import { describe, it, expect } from "vitest";
import { DateTime } from "luxon";
import { estimateCampaign } from "@/modules/mailing/domain/schedule";
import { parseCampaignStep } from "@/modules/mailing/domain/campaign-steps";

// Mardi 5 janvier 2027, 9:00 Paris. Envois mar + jeu à 10:30.
const now = DateTime.fromISO("2027-01-05T09:00", { zone: "Europe/Paris" }).toJSDate();
const sendDays = [
  { dayOfWeek: 2, time: "10:30" },
  { dayOfWeek: 4, time: "10:30" },
];
const iso = (d: DateTime | null) => d?.toISODate() ?? null;

describe("estimateCampaign", () => {
  it("rien devant, 15/jour, 40 écoles → 3 jours d'envoi (mar, jeu, mar)", () => {
    const e = estimateCampaign({ count: 40, ahead: 0, dailyCap: 15, sendDays, now });
    expect(iso(e.start)).toBe("2027-01-05");
    expect(iso(e.end)).toBe("2027-01-12");
    expect(e.sendDays).toBe(3);
  });

  it("derrière 20 mails déjà programmés : démarre au 2e jour", () => {
    const e = estimateCampaign({ count: 10, ahead: 20, dailyCap: 15, sendDays, now });
    expect(iso(e.start)).toBe("2027-01-07");
    expect(iso(e.end)).toBe("2027-01-07");
  });

  it("créneau du jour déjà passé : commence au suivant", () => {
    const late = DateTime.fromISO("2027-01-05T11:00", { zone: "Europe/Paris" }).toJSDate();
    expect(iso(estimateCampaign({ count: 1, ahead: 0, dailyCap: 15, sendDays, now: late }).start)).toBe("2027-01-07");
  });

  it("deux heures d'envoi le même jour partagent le plafond", () => {
    const twice = [...sendDays, { dayOfWeek: 2, time: "15:00" }];
    expect(estimateCampaign({ count: 15, ahead: 0, dailyCap: 15, sendDays: twice, now }).sendDays).toBe(1);
  });

  it("sans heure d'envoi ou sans destinataire → pas d'estimation", () => {
    expect(estimateCampaign({ count: 5, ahead: 0, dailyCap: 15, sendDays: [], now }).end).toBeNull();
    expect(estimateCampaign({ count: 0, ahead: 0, dailyCap: 15, sendDays, now }).end).toBeNull();
  });

  it("?etape= : valeur connue, sinon « message »", () => {
    expect(parseCampaignStep("verifier")).toBe("verifier");
    expect(parseCampaignStep("x")).toBe("message");
  });
});
