import { Sidebar } from "@/modules/shared/ui/sidebar";
import { FeedbackProvider } from "@/modules/shared/ui/feedback";
import { requireSession } from "@/modules/shared/auth/session";
import { logger } from "@/modules/shared/logger";
import { mailingNavItems, type NavCounts } from "@/modules/mailing/ui/nav";
import { countMeta } from "@/modules/mailing/repositories/company-meta-repo";
import { countQueueByStatus } from "@/modules/mailing/repositories/mail-queue-repo";

// Compteurs de la sidebar : best-effort, une erreur Mongo ne doit pas
// empêcher l'affichage de l'app.
async function navCounts(): Promise<NavCounts> {
  try {
    const [repliesToHandle, failed] = await Promise.all([
      countMeta({ paused: true, pausedReason: "reply" }),
      countQueueByStatus("failed"),
    ]);
    return { repliesToHandle, failed };
  } catch (err) {
    logger.warn("layout.nav_counts_failed", { error: err instanceof Error ? err.message : String(err) });
    return { repliesToHandle: 0, failed: 0 };
  }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const counts = await navCounts();
  return (
    <FeedbackProvider>
      <div className="flex min-h-screen">
        <Sidebar items={mailingNavItems(counts)} />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </FeedbackProvider>
  );
}
