import { redirect } from "next/navigation";
import { legacyLogHref } from "@/modules/mailing/domain/envois";

// Ancien « Journal » : onglet « Envoyés » de /mailing/envois. Conservé en
// redirection (liens d'anciennes notifs Pushover, favoris).
export default async function LegacyLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(legacyLogHref(await searchParams));
}
