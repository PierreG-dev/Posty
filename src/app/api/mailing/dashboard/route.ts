import { NextResponse } from "next/server";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { countPendingBreakdown } from "@/modules/mailing/repositories/mail-queue-repo";
import { countBreakdownOnParisDay } from "@/modules/mailing/repositories/mail-log-repo";
import { computeNextSlot } from "@/modules/mailing/domain/schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getMailSettings();
  const now = new Date();
  const [sentToday, pending] = await Promise.all([
    countBreakdownOnParisDay(now),
    countPendingBreakdown(),
  ]);
  return NextResponse.json({
    settings: {
      dailyCap: settings.dailyCap,
      paused: settings.paused,
      dryRun: settings.dryRun,
      sendDays: settings.sendDays,
      jitter: settings.jitter,
    },
    sentToday,
    pending,
    nextSlot: computeNextSlot(settings.sendDays, now, settings.blackouts)?.toUTC().toISO() ?? null,
  });
}

