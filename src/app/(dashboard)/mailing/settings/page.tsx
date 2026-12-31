import { getMailSettingsForUi } from "@/modules/mailing/repositories/mail-settings-repo";
import { env } from "@/modules/shared/env";
import { getPushoverStatus } from "@/modules/shared/settings/repo";
import { SettingsEditor } from "@/modules/mailing/ui/settings-editor";

export const metadata = { title: "Réglages" };

export const dynamic = "force-dynamic";

export default async function MailingSettingsPage() {
  const [settings, pushover] = await Promise.all([getMailSettingsForUi(), getPushoverStatus()]);
  const e = env();
  const twentyConfigured = Boolean(e.TWENTY_API_URL && e.TWENTY_API_KEY);
  return <SettingsEditor initialSettings={settings} twentyConfigured={twentyConfigured} pushover={pushover} />;
}
