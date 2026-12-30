import cron from "node-cron";
import { connectDb } from "@/modules/shared/db/mongoose";
import { withLock } from "@/modules/shared/locks/lock";
import { logger } from "@/modules/shared/logger";
import { nowParis } from "@/modules/shared/luxon";
import { mailingEligibilityJob } from "./jobs/mailing-eligibility";
import { mailingSendTickJob } from "./jobs/mailing-send";
import { mailingBackfillGreetingsJob } from "./jobs/mailing-backfill-greetings";
import { mailingImapInspectJob } from "./jobs/mailing-imap-inspect";
import { checkMissedJobs } from "@/modules/mailing/services/job-health";

const MAIL_ELIGIBILITY_LOCK = "mail:eligibility";
const MAIL_ELIGIBILITY_TTL_S = 15 * 60;
const MAIL_BACKFILL_LOCK = "mail:backfill-greetings";
const MAIL_BACKFILL_TTL_S = 15 * 60;
const MAIL_IMAP_LOCK = "mail:imap-inspect";
const MAIL_IMAP_TTL_S = 15 * 60;

/**
 * Tick minute. Le send-tick fait son propre filtrage horaire (no-op hors
 * créneau) et a son propre verrou (`mail:send-tick`, 30 min) : deux workers
 * ne peuvent pas envoyer en parallèle.
 */
async function tick(): Promise<void> {
  const now = new Date();
  logger.debug("worker.tick", { now: nowParis().toFormat("yyyy-LL-dd HH:mm:ss") });
  await mailingSendTickJob(now);
}

async function underLock(key: string, ttlS: number, name: string, fn: () => Promise<void>): Promise<void> {
  const r = await withLock(key, ttlS, async () => {
    await fn();
    return true;
  });
  if (r === null) logger.debug(`worker.${name}.skipped`, { reason: "lock held" });
}

async function hourlyHealthCheck(): Promise<void> {
  try {
    const missed = await checkMissedJobs(new Date());
    if (missed.length > 0) logger.warn("worker.health.missed", { count: missed.length });
  } catch (err) {
    logger.error("worker.health.error", { err: err instanceof Error ? err.message : String(err) });
  }
}

function schedule(expr: string, name: string, fn: () => Promise<void>): void {
  cron.schedule(
    expr,
    () => {
      void fn().catch((err) => logger.error(`worker.${name}.error`, { err: String(err) }));
    },
    { timezone: "Europe/Paris" },
  );
}

async function main(): Promise<void> {
  await connectDb();
  logger.info("worker.boot", {
    tz: process.env.TZ ?? "unset",
    nodeVersion: process.version,
  });

  // Tick minute. Le calendrier interne (Luxon) est ancré Paris, quel que soit
  // le TZ du conteneur.
  schedule("* * * * *", "tick", tick);

  // Backfill des salutations à 5:00 Paris (§6.1 CDC-02, hors boucle d'envoi).
  schedule("0 5 * * *", "mail.backfill", () =>
    underLock(MAIL_BACKFILL_LOCK, MAIL_BACKFILL_TTL_S, "mail.backfill", mailingBackfillGreetingsJob),
  );

  // Éligibilité à 6:00 Paris (§5 CDC-02).
  schedule("0 6 * * *", "mail.eligibility", () =>
    underLock(MAIL_ELIGIBILITY_LOCK, MAIL_ELIGIBILITY_TTL_S, "mail.eligibility", () =>
      mailingEligibilityJob(new Date()),
    ),
  );

  // Inspection IMAP à 7:00 Paris (§8 CDC-02) — bounces + réponses. Décalé
  // d'1h après l'éligibilité pour ne pas se croiser.
  schedule("0 7 * * *", "mail.imap", () =>
    underLock(MAIL_IMAP_LOCK, MAIL_IMAP_TTL_S, "mail.imap", mailingImapInspectJob),
  );

  // B12 — créneaux / jobs ratés : toutes les heures (à :15) et au boot (un
  // redémarrage après une panne signale ce qui n'a pas tourné).
  schedule("15 * * * *", "health", hourlyHealthCheck);

  // Un tick immédiat au démarrage pour visibilité.
  await tick();
  await hourlyHealthCheck();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
