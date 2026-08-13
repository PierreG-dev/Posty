import { DateTime } from "luxon";
import { logger } from "@/modules/shared/logger";
import type { TwentyClient, TwentyCompany, TwentyCompanyPatch } from "@/modules/mailing/twenty/types";
import type { MailSettings } from "@/modules/mailing/domain/mail-settings";

// §6.2 & §3.1 — après un envoi de séquence, Posty PATCH Twenty EXACTEMENT sur
// les champs déjà écrits par n8n. Aucun champ nouveau. C'est ce qui permet le
// retour arrière n8n → Posty et vice-versa.

export interface AfterSendContext {
  company: TwentyCompany;
  step: 0 | 1 | 2;
  messageId: string;
  sentAt: Date;
  settings: MailSettings;
}

/**
 * Construit et applique le patch Twenty après un envoi de séquence réussi.
 * - `followupCount` +1
 * - `lastContactedAt` = maintenant (UTC ISO)
 * - `lastMessageId` = <Message-ID>
 * - `messageReferences` = concat des Message-Id du fil (préfixe existant)
 * - `nextFollowupAt` = maintenant + delays[step] jours (delay APRÈS l'envoi
 *   du step qu'on vient de faire, i.e. délai avant le step suivant).
 *   Après le step 2, il n'y a plus rien : delays est de longueur 2, donc
 *   delays[2] est undefined et on ne renseigne pas nextFollowupAt. Le prospect
 *   sort de la séquence de fait (l'éligibilité skip followupCount > 2).
 * - `toContact` : passe à `false` sur step 0 → 1 → 2 (le contact est en cours
 *   de traitement, la sortie de l'entonnoir).
 * En dryRun, `applyTwentyAfterSend` n'est pas appelée (§plan) — le send-tick
 * skip la partie Twenty.
 */
export function buildAfterSendPatch(ctx: AfterSendContext): TwentyCompanyPatch {
  const delays = ctx.settings.sequence.delays;
  // §6.2 — followupCount déterministe par le step envoyé (0→1, 1→2, 2→3),
  // pas un incrément relatif à ctx.company.followupCount. Sinon une écriture
  // tierce entre `getCompany` et `patchCompany` (n8n legacy, workflow Twenty,
  // édition manuelle) dérive le compteur — cf. incident Next Forma 2026-08-11.
  const patch: TwentyCompanyPatch = {
    followupCount: ctx.step + 1,
    lastContactedAt: ctx.sentAt.toISOString(),
    lastMessageId: ctx.messageId,
    messageReferences: joinReferences(ctx.company.messageReferences, ctx.messageId),
    toContact: false,
  };
  const delayForNext = delays[ctx.step];
  if (delayForNext != null) {
    const nextAt = DateTime.fromJSDate(ctx.sentAt).plus({ days: delayForNext });
    patch.nextFollowupAt = nextAt.toUTC().toISO() ?? undefined;
  }
  return patch;
}

export async function applyTwentyAfterSend(
  twenty: TwentyClient,
  ctx: AfterSendContext,
): Promise<void> {
  const actual = ctx.company.followupCount ?? 0;
  if (actual !== ctx.step) {
    // Un tiers a écrit `followupCount` entre l'enqueue et le send : n8n
    // legacy encore actif, workflow serveur Twenty, script manuel. Le patch
    // repose la valeur attendue (`step + 1`) quoi qu'il arrive ; on trace
    // pour pouvoir identifier la source.
    logger.warn("mailing.twenty.followup_drift", {
      companyId: ctx.company.id,
      step: ctx.step,
      expected: ctx.step,
      actual,
    });
  }
  const patch = buildAfterSendPatch(ctx);
  await twenty.patchCompany(ctx.company.id, patch);
}

/** Concatène le Message-ID au champ `messageReferences` existant. */
function joinReferences(existing: string | null, messageId: string): string {
  const previous = (existing ?? "").trim();
  const clean = messageId.trim();
  if (!previous) return clean;
  if (previous.includes(clean)) return previous;
  return `${previous} ${clean}`.trim();
}
