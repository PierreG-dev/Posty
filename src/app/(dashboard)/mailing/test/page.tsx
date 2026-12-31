import { listCampaigns } from "@/modules/mailing/repositories/campaigns-repo";
import { listQueue } from "@/modules/mailing/repositories/mail-queue-repo";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { TestMailForm } from "@/modules/mailing/ui/test-mail-form";

export const metadata = { title: "Tester un mail" };

export const dynamic = "force-dynamic";

export default async function MailingTestPage() {
  const [campaigns, recent, settings] = await Promise.all([
    listCampaigns(),
    listQueue({ test: true, sort: "recent", limit: 15 }),
    getMailSettings(),
  ]);
  return (
    <TestMailForm
      campaigns={campaigns.map((c) => ({ _id: c._id, name: c.name, status: c.status }))}
      recent={recent.map((e) => ({
        _id: e._id,
        subject: e.subject,
        to: e.snapshot.email,
        status: e.status,
        kind: e.kind,
        sequenceStep: e.sequenceStep,
        lastError: e.lastError,
        createdAt: e.createdAt.toISOString(),
      }))}
      defaultTo={settings.smtp.from}
      dryRun={settings.dryRun}
      signatureActive={settings.signature.enabled && settings.signature.html.trim().length > 0}
    />
  );
}
