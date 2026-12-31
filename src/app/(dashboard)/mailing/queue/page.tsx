import { redirect } from "next/navigation";
import { legacyQueueHref } from "@/modules/mailing/domain/envois";

// Ancienne « File » : fusionnée dans /mailing/envois. Conservée en
// redirection (liens d'anciennes notifs Pushover, favoris).
export default async function LegacyQueuePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(legacyQueueHref(await searchParams));
}
