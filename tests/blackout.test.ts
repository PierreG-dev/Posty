import { describe, it, expect } from "vitest";
import { DateTime } from "luxon";
import { blackoutOn, blackoutSchema, blackoutRangeLabel, upcomingBlackouts } from "@/modules/mailing/domain/blackout";
import { computeNextSlot, estimateCampaign } from "@/modules/mailing/domain/schedule";
import { findMissedOccurrences } from "@/modules/mailing/domain/job-runs";

const paris = (iso: string) => DateTime.fromISO(iso, { zone: "Europe/Paris" });
const noel = { from: "2026-12-19", to: "2027-01-04", label: "Noël" };
const sendDays = [
  { dayOfWeek: 2, time: "10:30" },
  { dayOfWeek: 4, time: "10:30" },
];

describe("périodes sans envoi", () => {
  it("bornes incluses, en jours Paris", () => {
    expect(blackoutOn(paris("2026-12-19T00:05"), [noel])).toEqual(noel);
    expect(blackoutOn(paris("2027-01-04T23:50"), [noel])).toEqual(noel);
    expect(blackoutOn(paris("2027-01-05T00:00"), [noel])).toBeNull();
    // 18/12 23:30 Paris = 22:30 UTC : toujours le 18 → hors période
    expect(blackoutOn(new Date("2026-12-18T22:30:00Z"), [noel])).toBeNull();
  });

  it("validation : dates ISO, fin ≥ début", () => {
    expect(blackoutSchema.safeParse(noel).success).toBe(true);
    expect(blackoutSchema.safeParse({ from: "2027-01-04", to: "2026-12-19" }).success).toBe(false);
    expect(blackoutSchema.safeParse({ from: "", to: "2027-01-01" }).success).toBe(false);
    expect(blackoutSchema.safeParse({ from: "2027-02-30", to: "2027-03-01" }).success).toBe(false);
  });

  it("prochain envoi : saute la période (mar 22/12 → mar 05/01)", () => {
    const next = computeNextSlot(sendDays, paris("2026-12-21T12:00").toJSDate(), [noel]);
    expect(next?.toISO()?.slice(0, 16)).toBe("2027-01-05T10:30");
    // sans période : jeu 24/12
    expect(computeNextSlot(sendDays, paris("2026-12-21T12:00").toJSDate())?.toISODate()).toBe("2026-12-22");
  });

  it("estimation de campagne : les jours de la période ne comptent pas", () => {
    const e = estimateCampaign({ count: 15, ahead: 0, dailyCap: 15, sendDays, now: paris("2026-12-21T12:00").toJSDate(), blackouts: [noel] });
    expect(e.start?.toISODate()).toBe("2027-01-05");
  });

  it("santé du worker : un créneau dans une période n'est pas « raté »", () => {
    const now = paris("2026-12-22T12:00").toJSDate();
    const runs = new Map();
    const missed = findMissedOccurrences(now, sendDays, runs, [noel]).filter((m) => m.job === "send");
    expect(missed).toHaveLength(0);
    expect(findMissedOccurrences(now, sendDays, runs).filter((m) => m.job === "send")).toHaveLength(1);
  });

  it("affichage", () => {
    expect(blackoutRangeLabel(noel)).toBe("du 19/12 au 04/01");
    expect(upcomingBlackouts(paris("2027-01-10T10:00").toJSDate(), [noel])).toEqual([]);
  });
});
