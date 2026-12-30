import { describe, it, expect } from "vitest";
import { DateTime } from "luxon";
import { findMissedOccurrences, type JobRunState, type MailJob } from "@/modules/mailing/domain/job-runs";

const paris = (iso: string) => DateTime.fromISO(iso, { zone: "Europe/Paris" }).toJSDate();

function runs(entries: Partial<Record<MailJob, string>>): Map<MailJob, JobRunState> {
  const m = new Map<MailJob, JobRunState>();
  for (const [job, at] of Object.entries(entries) as Array<[MailJob, string]>) {
    m.set(job, { job, lastRunAt: paris(at), lastOk: true, lastSummary: null, lastMissedAlertFor: null });
  }
  return m;
}

// Mardi 14/07/2026, créneau mar 10:30.
const SEND_DAYS = [{ dayOfWeek: 2, time: "10:30" }];

describe("findMissedOccurrences — B12", () => {
  it("tout a tourné → rien de raté", () => {
    const now = paris("2026-07-14T12:00");
    const r = runs({
      backfill: "2026-07-14T05:00:02",
      eligibility: "2026-07-14T06:00:01",
      imap: "2026-07-14T07:00:03",
      send: "2026-07-14T10:29:45", // fenêtre ouverte 15 s avant l'heure
    });
    expect(findMissedOccurrences(now, SEND_DAYS, r)).toEqual([]);
  });

  it("worker arrêté de 10:00 à 11:00 → créneau d'envoi de 10:30 raté", () => {
    const now = paris("2026-07-14T11:15");
    const r = runs({
      backfill: "2026-07-14T05:00",
      eligibility: "2026-07-14T06:00",
      imap: "2026-07-14T07:00",
      send: "2026-07-09T14:00", // jeudi précédent
    });
    const missed = findMissedOccurrences(now, SEND_DAYS, r);
    expect(missed.map((m) => m.job)).toEqual(["send"]);
    expect(missed[0]!.scheduledAt.toISOString()).toBe(paris("2026-07-14T10:30").toISOString());
  });

  it("marge de grâce : 10:35, le créneau de 10:30 n'est pas encore déclaré raté", () => {
    const now = paris("2026-07-14T10:35");
    const r = runs({ backfill: "2026-07-14T05:00", eligibility: "2026-07-14T06:00", imap: "2026-07-14T07:00" });
    expect(findMissedOccurrences(now, SEND_DAYS, r).map((m) => m.job)).not.toContain("send");
  });

  it("jamais tourné → toutes les occurrences des dernières 24 h", () => {
    const now = paris("2026-07-14T08:00");
    const jobs = findMissedOccurrences(now, SEND_DAYS, new Map()).map((m) => m.job);
    // Fenêtre [13/07 08:00 ; 14/07 07:50] : seuls les jobs du 14 y tombent.
    expect(jobs).toEqual(["backfill", "eligibility", "imap"]);
  });
});

describe("computeNextSlot", () => {
  it("mardi 09:00 → mardi 10:30 ; mardi 11:00 → jeudi 14:00 ; aucun créneau → null", async () => {
    const { computeNextSlot } = await import("@/modules/mailing/domain/schedule");
    const days = [
      { dayOfWeek: 2, time: "10:30" },
      { dayOfWeek: 4, time: "14:00" },
    ];
    expect(computeNextSlot(days, paris("2026-07-14T09:00"))?.toISO()).toContain("2026-07-14T10:30");
    expect(computeNextSlot(days, paris("2026-07-14T11:00"))?.toISO()).toContain("2026-07-16T14:00");
    expect(computeNextSlot([], paris("2026-07-14T11:00"))).toBeNull();
  });
});
