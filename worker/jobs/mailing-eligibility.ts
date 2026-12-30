import { logger } from "@/modules/shared/logger";
import { runEligibilityTick } from "@/modules/mailing/services/eligibility-tick";
import { trackJobRun } from "@/modules/mailing/services/job-health";

export async function mailingEligibilityJob(now: Date): Promise<void> {
  try {
    const res = await runEligibilityTick({ now });
    logger.info("worker.mail.eligibility.done", { ...res });
    await trackJobRun("eligibility", now, {
      ok: res.errors === 0,
      summary: `${res.scanned} scannés, ${res.enqueued} enfilés, ${res.reconciled} réconciliés, ${res.errors} erreur(s)`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("worker.mail.eligibility.error", { err: msg });
    await trackJobRun("eligibility", now, { ok: false, summary: msg });
  }
}
