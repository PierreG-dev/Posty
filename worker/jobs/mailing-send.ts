import { logger } from "@/modules/shared/logger";
import { runSendTick } from "@/modules/mailing/services/send-tick";
import { trackJobRun } from "@/modules/mailing/services/job-health";

// Tick minute — `runSendTick` filtre en interne (isInSendWindow). Cette
// fine-tuning est déportée dans le service pour rester testable indépendamment
// du planificateur cron.
export async function mailingSendTickJob(now: Date): Promise<void> {
  try {
    const res = await runSendTick({
      now,
      onWindowOpen: () => trackJobRun("send", now, { ok: true, summary: "créneau ouvert" }),
    });
    if (res.matchedSlot) {
      logger.info("worker.mail.send.tick", { ...res });
      await trackJobRun("send", now, {
        ok: res.failed === 0,
        summary: res.skippedReason
          ? `ignoré : ${res.skippedReason}`
          : `${res.sent} envoyé(s), ${res.failed} échec(s), ${res.cancelled} annulé(s)${res.quotaReached ? ", quota atteint" : ""}`,
      });
    }
  } catch (err) {
    logger.error("worker.mail.send.error", {
      err: err instanceof Error ? err.message : String(err),
    });
    await trackJobRun("send", now, { ok: false, summary: err instanceof Error ? err.message : String(err) });
  }
}
