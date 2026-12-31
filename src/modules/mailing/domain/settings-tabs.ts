// Onglets de /mailing/settings (?onglet=…), pilotables par URL.

export const SETTINGS_TABS = ["mode", "smtp", "imap", "twenty", "signature", "salutations", "notifications"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export function parseSettingsTab(v: string | string[] | undefined): SettingsTab {
  const s = Array.isArray(v) ? v[0] : v;
  return (SETTINGS_TABS as readonly string[]).includes(s ?? "") ? (s as SettingsTab) : "mode";
}
