import { logger } from "@/modules/shared/logger";
import { runImapInspect } from "@/modules/mailing/services/imap-inspect-tick";
import { trackJobRun } from "@/modules/mailing/services/job-health";

// Wrapper worker — quotidien, à 7 h Paris (1h après l'éligibilité pour ne
// pas croiser les jobs).
export async function mailingImapInspectJob(): Promise<void> {
  const at = new Date();
  try {
    const r = await runImapInspect();
    logger.info("worker.mailing.imap.done", { ...r });
    await trackJobRun("imap", at, {
      ok: r.errors === 0,
      summary: `${r.scanned} lus, ${r.replies} réponse(s), ${r.bouncesHard} hard / ${r.bouncesSoft} soft bounce(s)`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("worker.mailing.imap.error", { error: msg });
    await trackJobRun("imap", at, { ok: false, summary: msg });
  }
}
