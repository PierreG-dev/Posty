import { getMailSettings, redactSecrets } from "@/modules/mailing/repositories/mail-settings-repo";
import { listTemplates } from "@/modules/mailing/repositories/mail-templates-repo";
import { listBlocks } from "@/modules/mailing/repositories/mail-blocks-repo";
import { stepFromMailParam } from "@/modules/mailing/domain/mail-param";
import { SequenceEditor } from "@/modules/mailing/ui/sequence-editor";

export const metadata = { title: "Séquence" };

export const dynamic = "force-dynamic";

// ?mail=premier|relance1|relance2 : mail affiché dans l'éditeur.
export default async function SequencePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, settings, templates, blocks] = await Promise.all([searchParams, getMailSettings(), listTemplates(), listBlocks()]);
  return (
    <SequenceEditor
      initialSettings={redactSecrets(settings)}
      initialTemplates={templates}
      initialBlocks={blocks}
      initialStep={stepFromMailParam(sp.mail) ?? 0}
    />
  );
}
