import { logger } from "@/modules/shared/logger";
import { backfillGreetings } from "@/modules/mailing/services/greeting";
import { trackJobRun } from "@/modules/mailing/services/job-health";

// Job de rattrapage §6.1 : remplit les salutations manquantes en dehors de
// toute boucle d'envoi.
export async function mailingBackfillGreetingsJob(): Promise<void> {
  const at = new Date();
  try {
    const res = await backfillGreetings();
    logger.info("worker.mail.backfill.done", { ...res });
    await trackJobRun("backfill", at, {
      ok: res.errors === 0,
      summary: `${res.scanned} scannés, ${res.filled} remplies, ${res.errors} erreur(s)`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("worker.mail.backfill.error", { err: msg });
    await trackJobRun("backfill", at, { ok: false, summary: msg });
  }
}
