import { describe, it, expect } from "vitest";
import { DateTime } from "luxon";
import { previewNextRun, type PendingLite } from "@/modules/mailing/domain/next-run";
import { eligibilityRunsBefore } from "@/modules/mailing/services/today";

const seq = (step: number, name: string): PendingLite => ({ kind: "sequence", sequenceStep: step, name });
const camp = (name: string): PendingLite => ({ kind: "campaign", sequenceStep: null, name });

describe("previewNextRun — même règle que la boucle d'envoi", () => {
  it("relances toujours, puis premiers mails puis campagnes jusqu'au plafond", () => {
    const pending = [seq(1, "A"), seq(2, "B"), seq(0, "C"), seq(0, "D"), camp("E"), camp("F")];
    const p = previewNextRun(pending, 5, 0);
    expect(p.relances).toEqual({ count: 2, sample: ["A", "B"] });
    expect(p.premiers.count).toBe(2);
    expect(p.campagnes).toEqual({ count: 1, sample: ["E"] });
    expect(p.total).toBe(5);
    expect(p.leftOver).toBe(1);
  });

  it("les relances dépassent le plafond ; rien d'autre ne part", () => {
    const p = previewNextRun([seq(1, "A"), seq(1, "B"), seq(0, "C")], 1, 0);
    expect(p.relances.count).toBe(2);
    expect(p.premiers.count).toBe(0);
    expect(p.leftOver).toBe(1);
  });

  it("tient compte de ce qui est déjà parti le jour même", () => {
    const p = previewNextRun([seq(0, "A"), seq(0, "B"), seq(0, "C")], 10, 8);
    expect(p.premiers.count).toBe(2);
    expect(p.leftOver).toBe(1);
  });

  it("échantillon limité à 3 noms", () => {
    const p = previewNextRun(["a", "b", "c", "d"].map((n) => seq(0, n)), 10, 0);
    expect(p.premiers).toEqual({ count: 4, sample: ["a", "b", "c"] });
  });
});

describe("eligibilityRunsBefore — note « d'autres mails peuvent s'ajouter »", () => {
  const paris = (iso: string) => DateTime.fromISO(iso, { zone: "Europe/Paris" });
  it("créneau le jour même après 6:00, maintenant 9:00 → non", () => {
    expect(eligibilityRunsBefore(paris("2027-01-05T09:00").toJSDate(), paris("2027-01-05T10:30"))).toBe(false);
  });
  it("maintenant 5:00, créneau 10:30 → oui (6:00 passe avant)", () => {
    expect(eligibilityRunsBefore(paris("2027-01-05T05:00").toJSDate(), paris("2027-01-05T10:30"))).toBe(true);
  });
  it("créneau le lendemain → oui", () => {
    expect(eligibilityRunsBefore(paris("2027-01-05T11:00").toJSDate(), paris("2027-01-07T10:30"))).toBe(true);
  });
});
