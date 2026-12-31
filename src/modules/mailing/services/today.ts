import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { countQueueByStatus, listQueue } from "@/modules/mailing/repositories/mail-queue-repo";
import {
  countBreakdownOnParisDay,
  countCompaniesContacted,
  countSentPerParisDay,
  hasRealTestMail,
} from "@/modules/mailing/repositories/mail-log-repo";
import { listConnectionChecks } from "@/modules/mailing/repositories/connection-checks-repo";
import { setupSteps, type SetupStep } from "@/modules/mailing/domain/setup";
import { countMeta, metaStats } from "@/modules/mailing/repositories/company-meta-repo";
import { getJobHealth, type JobHealthRow } from "@/modules/mailing/services/job-health";
import { computeNextSlot } from "@/modules/mailing/domain/schedule";
import { previewNextRun, type NextRunPreview } from "@/modules/mailing/domain/next-run";
import type { MailSettings } from "@/modules/mailing/domain/mail-settings";
import { blackoutOn, type Blackout } from "@/modules/mailing/domain/blackout";

// Données de la page « Aujourd'hui » : ce qui est à traiter, ce qui part au
// prochain créneau, et si la prospection fonctionne (semaine, depuis le début).
// Lecture seule. Tous les comptes excluent les tests et la simulation.

export interface TodayData {
  settings: MailSettings;
  sentToday: number;
  todo: { replies: number; failed: number; firstFailedName: string | null; hardBounces: number; sending: number };
  next: {
    /** ISO du prochain créneau, null si aucun créneau configuré. */
    at: string | null;
    preview: NextRunPreview;
    /** La vérification de 6:00 aura lieu avant ce créneau : d'autres mails peuvent s'ajouter. */
    moreMayCome: boolean;
  };
  week: { perDay: Array<{ day: string; count: number }>; sent: number; replies: number; hardBounces: number };
  funnel: { contacted: number; replied: number; promoted: number };
  health: JobHealthRow[];
  /** Période sans envoi en cours, s'il y en a une. */
  blackoutNow: Blackout | null;
  /** Checklist « Pour démarrer » ; toutes les étapes faites = masquée. */
  setup: SetupStep[];
}

/** Le job d'éligibilité (6:00) tourne-t-il entre `now` et le créneau ? */
export function eligibilityRunsBefore(now: Date, slot: DateTime): boolean {
  const nowP = DateTime.fromJSDate(now).setZone(PARIS);
  let six = nowP.set({ hour: 6, minute: 0, second: 0, millisecond: 0 });
  if (six <= nowP) six = six.plus({ days: 1 });
  return six < slot;
}

export async function loadToday(now: Date = new Date()): Promise<TodayData> {
  const weekStart = DateTime.fromJSDate(now).setZone(PARIS).startOf("week");
  const [settings, today, replies, hardBounces, failed, sending, failedFirst, pending, perDay, meta, contacted, health, checks, testSent] =
    await Promise.all([
      getMailSettings(),
      countBreakdownOnParisDay(now),
      countMeta({ paused: true, pausedReason: "reply" }),
      countMeta({ bounceKind: "hard" }),
      countQueueByStatus("failed"),
      countQueueByStatus("sending"),
      listQueue({ status: "failed", test: false, sort: "updated", limit: 1 }),
      listQueue({ status: "pending", test: false, sort: "priority", limit: 500 }),
      countSentPerParisDay(weekStart.toJSDate(), 7),
      metaStats(weekStart.toJSDate()),
      countCompaniesContacted(),
      getJobHealth(now),
      listConnectionChecks(),
      hasRealTestMail(),
    ]);

  const slot = computeNextSlot(settings.sendDays, now, settings.blackouts);
  const slotIsToday = slot ? slot.hasSame(DateTime.fromJSDate(now).setZone(PARIS), "day") : false;
  const preview = previewNextRun(
    pending.map((e) => ({ kind: e.kind, sequenceStep: e.sequenceStep, name: e.snapshot.name })),
    settings.dailyCap,
    slotIsToday ? today.total : 0,
  );

  return {
    settings,
    sentToday: today.total,
    todo: { replies, failed, firstFailedName: failedFirst[0]?.snapshot.name ?? null, hardBounces, sending },
    next: { at: slot?.toISO() ?? null, preview, moreMayCome: slot ? eligibilityRunsBefore(now, slot) : false },
    week: {
      perDay,
      sent: perDay.reduce((n, d) => n + d.count, 0),
      replies: meta.repliedSince,
      hardBounces: meta.hardBouncesSince,
    },
    funnel: { contacted, replied: meta.replied, promoted: meta.promoted },
    health,
    blackoutNow: blackoutOn(now, settings.blackouts),
    setup: setupSteps({
      checks,
      signatureEnabled: settings.signature.enabled && settings.signature.html.trim().length > 0,
      testMailSent: testSent,
      dryRun: settings.dryRun,
    }),
  };
}
