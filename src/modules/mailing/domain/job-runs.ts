import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";
import type { SendDay } from "./mail-settings";
import { blackoutOn, type Blackout } from "./blackout";

// B12 — santé des jobs planifiés. Le créneau d'envoi reste à ±30 s (décision
// utilisateur) : si le worker est arrêté à ce moment, rien ne part avant le
// créneau suivant. On ne rattrape pas, mais on le DIT (Pushover + dashboard).

export const MAIL_JOBS = ["send", "eligibility", "imap", "backfill"] as const;
export type MailJob = (typeof MAIL_JOBS)[number];

export const MAIL_JOB_LABELS: Record<MailJob, string> = {
  send: "Envoi aux heures prévues",
  eligibility: "Programmation des mails (6:00)",
  imap: "Lecture des réponses et rejets (7:00)",
  backfill: "Préparation des salutations (5:00)",
};

/** Heures fixes (Paris) des jobs quotidiens — miroir des cron de worker/index.ts. */
export const DAILY_JOB_HOURS: Record<Exclude<MailJob, "send">, number> = {
  backfill: 5,
  eligibility: 6,
  imap: 7,
};

export interface JobRunState {
  job: MailJob;
  lastRunAt: Date | null;
  lastOk: boolean | null;
  lastSummary: string | null;
  /** Dernière occurrence ratée déjà notifiée — une seule alerte par occurrence. */
  lastMissedAlertFor: Date | null;
}

export interface MissedOccurrence {
  job: MailJob;
  scheduledAt: Date;
}

// Délai avant de déclarer une occurrence ratée : laisse le temps au job de
// tourner et d'écrire son run (un envoi peut durer, mais il écrit dès son
// entrée dans la fenêtre).
const GRACE_MIN = 10;
const LOOKBACK_H = 24;

/**
 * Occurrences programmées dans les dernières 24 h (moins la marge de grâce)
 * pour lesquelles aucun run n'a été enregistré après l'heure prévue.
 * Fonction pure — la boucle de notification vit dans services/job-health.ts.
 */
export function findMissedOccurrences(
  now: Date,
  sendDays: readonly SendDay[],
  runs: ReadonlyMap<MailJob, JobRunState>,
  blackouts: readonly Blackout[] = [],
): MissedOccurrence[] {
  const nowP = DateTime.fromJSDate(now).setZone(PARIS);
  const from = nowP.minus({ hours: LOOKBACK_H });
  const until = nowP.minus({ minutes: GRACE_MIN });
  const out: MissedOccurrence[] = [];

  const consider = (job: MailJob, occ: DateTime): void => {
    if (occ < from || occ > until) return;
    const last = runs.get(job)?.lastRunAt ?? null;
    // Tolérance de 60 s : le créneau d'envoi s'ouvre 30 s avant l'heure.
    if (last && last.getTime() >= occ.toMillis() - 60_000) return;
    out.push({ job, scheduledAt: occ.toJSDate() });
  };

  for (const day of [nowP.minus({ days: 1 }), nowP]) {
    for (const [job, hour] of Object.entries(DAILY_JOB_HOURS) as Array<[MailJob, number]>) {
      consider(job, day.set({ hour, minute: 0, second: 0, millisecond: 0 }));
    }
    // Période sans envoi : le créneau ne s'ouvre pas, ce n'est pas un raté.
    const off = blackouts.length > 0 && blackoutOn(day, blackouts) !== null;
    for (const slot of sendDays) {
      if (off || slot.dayOfWeek !== day.weekday) continue;
      const [h, m] = slot.time.split(":").map(Number);
      consider("send", day.set({ hour: h ?? 0, minute: m ?? 0, second: 0, millisecond: 0 }));
    }
  }
  return out.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}
