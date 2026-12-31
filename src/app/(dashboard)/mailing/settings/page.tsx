import { getMailSettingsForUi } from "@/modules/mailing/repositories/mail-settings-repo";
import { listConnectionChecks } from "@/modules/mailing/repositories/connection-checks-repo";
import { env } from "@/modules/shared/env";
import { getPushoverStatus } from "@/modules/shared/settings/repo";
import { parseSettingsTab } from "@/modules/mailing/domain/settings-tabs";
import { SettingsEditor, type SerializedCheck } from "@/modules/mailing/ui/settings-editor";

export const metadata = { title: "Réglages" };

export const dynamic = "force-dynamic";

// ?onglet=mode|smtp|imap|twenty|signature|salutations|notifications
export default async function MailingSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, settings, pushover, checks] = await Promise.all([searchParams, getMailSettingsForUi(), getPushoverStatus(), listConnectionChecks()]);
  const e = env();
  const twentyConfigured = Boolean(e.TWENTY_API_URL && e.TWENTY_API_KEY);
  const serialized: Partial<Record<keyof typeof checks, SerializedCheck>> = Object.fromEntries(
    Object.entries(checks).map(([k, c]) => [k, { ok: c.ok, at: c.at.toISOString(), detail: c.detail }]),
  );
  return (
    <SettingsEditor
      initialSettings={settings}
      twentyConfigured={twentyConfigured}
      pushover={pushover}
      checks={serialized}
      initialTab={parseSettingsTab(sp.onglet)}
    />
  );
}
