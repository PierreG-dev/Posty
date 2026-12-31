import { Alert } from "@/modules/shared/ui/primitives";
import { listAllCompanies, twentyFromEnv, type TwentyCompany } from "@/modules/mailing/twenty";
import { listMetaByIds } from "@/modules/mailing/repositories/company-meta-repo";
import { listQueue } from "@/modules/mailing/repositories/mail-queue-repo";
import { twentyCompanyUrl } from "@/modules/mailing/services/contact-actions";
import { ContactsList, type ContactRow } from "@/modules/mailing/ui/contacts-list";
import { parseContactFilters } from "@/modules/mailing/domain/contact-filters";
import { mailKindLabel } from "@/modules/mailing/domain/labels";
import { listSuppressions } from "@/modules/mailing/repositories/suppressions-repo";
import { suppressionMatcher } from "@/modules/mailing/domain/suppression";

export const metadata = { title: "Contacts" };

export const dynamic = "force-dynamic";

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filters = parseContactFilters(await searchParams);
  const client = twentyFromEnv();
  if (!client) {
    return (
      <div className="p-8">
        <Alert tone="warning">
          Twenty n&apos;est pas configuré. Renseigne <code>TWENTY_API_URL</code> et <code>TWENTY_API_KEY</code> dans l&apos;env.
        </Alert>
      </div>
    );
  }
  let items: TwentyCompany[] = [];
  let truncated = false;
  try {
    const r = await listAllCompanies(client);
    items = r.items;
    truncated = r.truncated;
  } catch (e) {
    return (
      <div className="p-8">
        <Alert tone="danger">Erreur Twenty : {e instanceof Error ? e.message : String(e)}</Alert>
      </div>
    );
  }

  const [metas, pending, suppressions] = await Promise.all([
    listMetaByIds(items.map((c) => c.id)),
    listQueue({ status: ["pending", "sending"], test: false, limit: 500 }),
    listSuppressions(),
  ]);
  const isSuppressed = suppressionMatcher(suppressions);
  const queuedBy = new Map<string, string>();
  for (const e of pending) {
    if (!queuedBy.has(e.companyId)) queuedBy.set(e.companyId, mailKindLabel(e.kind, e.sequenceStep));
  }

  const rows: ContactRow[] = items.map((c) => ({
    ...c,
    meta: metas.get(c.id) ?? null,
    queued: queuedBy.get(c.id) ?? null,
    twentyUrl: twentyCompanyUrl(c.id),
    suppressed: isSuppressed(c.contactEmail?.primaryEmail, c.id),
  }));
  return <ContactsList initial={rows} truncated={truncated} initialFilters={filters} />;
}
