import { listCampaigns } from "@/modules/mailing/repositories/campaigns-repo";
import { listQueue } from "@/modules/mailing/repositories/mail-queue-repo";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { TestMailForm } from "@/modules/mailing/ui/test-mail-form";
import { stepFromMailParam } from "@/modules/mailing/domain/mail-param";

export const metadata = { title: "Tester un mail" };

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// ?mail=premier|relance1|relance2 ou ?campagne=<id>, et ?contact=<companyId> :
// pré-remplissent le formulaire (lien « M'envoyer ce mail en test »).
export default async function MailingTestPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const step = stepFromMailParam(sp.mail);
  const campaignParam = one(sp.campagne);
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
      initialSource={
        campaignParam && campaigns.some((c) => c._id === campaignParam) ? `camp:${campaignParam}` : `seq:${step ?? 0}`
      }
      initialCompanyId={one(sp.contact) ?? ""}
    />
  );
}
