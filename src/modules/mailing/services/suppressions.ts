import { logger } from "@/modules/shared/logger";
import { addSuppression } from "@/modules/mailing/repositories/suppressions-repo";
import { normalizeSuppression, type Suppression, type SuppressionInput } from "@/modules/mailing/domain/suppression";

// Ajout manuel à la liste « Ne plus contacter » (page /mailing/exclusions).
// Les mails déjà programmés vers ces adresses sont annulés au moment de
// l'envoi (send-tick) : pas besoin de parcourir la file ici.
export async function addSuppressionEntry(
  input: SuppressionInput,
): Promise<{ ok: true; suppression: Suppression } | { ok: false; status: number; error: string }> {
  const norm = normalizeSuppression(input.value);
  if (!norm) return { ok: false, status: 400, error: "Saisir une adresse (contact@ecole.fr) ou un domaine (@ecole.fr)." };
  const suppression = await addSuppression({ ...norm, reason: input.reason, companyId: input.companyId });
  logger.info("mailing.suppression.added", { suppressionId: suppression._id, kind: norm.kind });
  return { ok: true, suppression };
}
