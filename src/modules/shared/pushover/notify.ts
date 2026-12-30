import { env } from "@/modules/shared/env";
import { getPushoverCredentials } from "@/modules/shared/settings/repo";
import { sendPushover, type PushoverPriority } from "./client";

/**
 * Envoie une Pushover si la config est présente et activée. Ne throw jamais :
 * une notif ratée ne casse pas le pipeline. Le chemin relatif est concaténé
 * à APP_URL pour donner un lien direct vers la page concernée (§11).
 * Renvoie `false` si rien n'est parti (désactivé, incomplet ou erreur).
 */
export async function notify(
  title: string,
  message: string,
  priority: PushoverPriority,
  urlPath?: string,
): Promise<boolean> {
  const creds = await getPushoverCredentials().catch(() => null);
  if (!creds) return false;
  return sendPushover(creds, {
    title,
    message,
    priority,
    ...(urlPath ? { url: `${env().APP_URL}${urlPath}`, urlTitle: "Ouvrir" } : {}),
  });
}
