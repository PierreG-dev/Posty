import { logger } from "@/modules/shared/logger";
import { formatParis } from "@/modules/shared/luxon";
import { notify } from "@/modules/shared/pushover/notify";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import {
  claimMissedAlert,
  listJobRuns,
  recordJobRun,
} from "@/modules/mailing/repositories/mail-job-runs-repo";
import {
  findMissedOccurrences,
  MAIL_JOB_LABELS,
  type MailJob,
  type MissedOccurrence,
} from "@/modules/mailing/domain/job-runs";

/**
 * Enregistre un run. Ne throw jamais : la télémétrie ne doit pas faire
 * échouer le job qu'elle observe.
 */
export async function trackJobRun(job: MailJob, at: Date, result: { ok: boolean; summary: string }): Promise<void> {
  try {
    await recordJobRun(job, at, result);
  } catch (err) {
    logger.warn("mailing.job_runs.record_failed", { job, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * B12 — appelé au boot du worker puis toutes les heures. Notifie (une fois
 * par occurrence) chaque créneau d'envoi / job quotidien qui n'a pas tourné.
 */
export async function checkMissedJobs(now: Date = new Date()): Promise<MissedOccurrence[]> {
  const [settings, runs] = await Promise.all([getMailSettings(), listJobRuns()]);
  const missed = findMissedOccurrences(now, settings.sendDays, runs);
  for (const m of missed) {
    if (!(await claimMissedAlert(m.job, m.scheduledAt))) continue;
    logger.error("mailing.job_missed", { job: m.job, scheduledAt: m.scheduledAt.toISOString() });
    await notify(
      "Posty",
      `⏰ ${MAIL_JOB_LABELS[m.job]} n'a pas tourné (prévu ${formatParis(m.scheduledAt, "dd/LL HH:mm")}) — worker arrêté ?`,
      1,
      "/mailing",
    );
  }
  return missed;
}
