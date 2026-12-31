import { Sidebar } from "@/modules/shared/ui/sidebar";
import { FeedbackProvider } from "@/modules/shared/ui/feedback";
import { requireSession } from "@/modules/shared/auth/session";
import { logger } from "@/modules/shared/logger";
import { mailingNavItems, mailingStatus, type NavCounts } from "@/modules/mailing/ui/nav";
import { countMeta } from "@/modules/mailing/repositories/company-meta-repo";
import { countQueueByStatus } from "@/modules/mailing/repositories/mail-queue-repo";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { SchoolSearch } from "@/modules/mailing/ui/school-search";

// Compteurs et mode de la sidebar : best-effort, une erreur Mongo ne doit pas
// empêcher l'affichage de l'app.
async function navState(): Promise<{ counts: NavCounts; mode: { paused: boolean; dryRun: boolean } | null }> {
  try {
    const [repliesToHandle, failed, settings] = await Promise.all([
      countMeta({ paused: true, pausedReason: "reply" }),
      countQueueByStatus("failed"),
      getMailSettings(),
    ]);
    return { counts: { repliesToHandle, failed }, mode: { paused: settings.paused, dryRun: settings.dryRun } };
  } catch (err) {
    logger.warn("layout.nav_counts_failed", { error: err instanceof Error ? err.message : String(err) });
    return { counts: { repliesToHandle: 0, failed: 0 }, mode: null };
  }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const { counts, mode } = await navState();
  return (
    <FeedbackProvider>
      <div className="flex min-h-screen">
        <Sidebar items={mailingNavItems(counts)} status={mode ? mailingStatus(mode) : null} top={<SchoolSearch />} />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </FeedbackProvider>
  );
}
