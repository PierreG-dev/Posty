import { logger } from "@/modules/shared/logger";
import { env } from "@/modules/shared/env";
import { listMeta, markPromoted, setBounce, setPaused } from "@/modules/mailing/repositories/company-meta-repo";
import { cancelPendingForCompany } from "@/modules/mailing/repositories/mail-queue-repo";
import { addSuppression, listSuppressions } from "@/modules/mailing/repositories/suppressions-repo";
import { companySuppressionValue, normalizeSuppression, suppressionMatcher } from "@/modules/mailing/domain/suppression";
import { twentyFromEnv } from "@/modules/mailing/twenty";
import type { TwentyClient, TwentyCompany } from "@/modules/mailing/twenty/types";
import type { CompanyMeta } from "@/modules/mailing/domain/company-meta";

// Actions humaines sur un contact (boîte, contacts). Les routes valident et
// délèguent ici.

export type ActionResult = { ok: true } | { ok: false; status: number; error: string };

function twentyOr503(deps: { twenty?: TwentyClient | null }): TwentyClient | ActionResult {
  const t = deps.twenty === undefined ? twentyFromEnv() : deps.twenty;
  return t ?? { ok: false, status: 503, error: "Twenty non configuré" };
}

function isClient(x: TwentyClient | ActionResult): x is TwentyClient {
  return typeof (x as TwentyClient).getCompany === "function";
}

/**
 * Lien vers la fiche Twenty. Suppose que l'app Twenty est servie sur la même
 * origine que l'API (cas standard self-hosted : https://crm.domaine/rest).
 */
export function twentyCompanyUrl(companyId: string): string | null {
  const base = env().TWENTY_API_URL;
  if (!base) return null;
  try {
    return `${new URL(base).origin}/object/company/${encodeURIComponent(companyId)}`;
  } catch {
    return null;
  }
}

/** §8.2 — « Passer en CLIENT » : PATCH status Twenty + lève la pause. */
export async function promoteToClient(companyId: string, deps: { twenty?: TwentyClient | null } = {}): Promise<ActionResult> {
  const twenty = twentyOr503(deps);
  if (!isClient(twenty)) return twenty;
  try {
    await twenty.patchCompany(companyId, { status: "CLIENT" });
  } catch (err) {
    return { ok: false, status: 502, error: err instanceof Error ? err.message : String(err) };
  }
  await setPaused(companyId, false, null);
  await markPromoted(companyId, new Date());
  return { ok: true };
}

/** Lève une pause (réponse ou manuelle). Le job d'éligibilité ré-enfilera. */
export async function resumeSequence(companyId: string): Promise<ActionResult> {
  await setPaused(companyId, false, null);
  return { ok: true };
}

/** Pause manuelle : sort le contact de la séquence et annule ce qui attend. */
export async function pauseManually(companyId: string): Promise<ActionResult & { cancelled?: number }> {
  await setPaused(companyId, true, "manual");
  const cancelled = await cancelPendingForCompany(companyId, "manual_pause");
  return { ok: true, cancelled };
}

/**
 * Réhabilite un contact en hard bounce (adresse corrigée dans Twenty,
 * faux positif…) : efface le bounce et remet `isAutoHandled=true`. Le
 * contact redevient éligible à la séquence dès le prochain job.
 */
export async function reactivateBounced(companyId: string, deps: { twenty?: TwentyClient | null } = {}): Promise<ActionResult> {
  const twenty = twentyOr503(deps);
  if (!isClient(twenty)) return twenty;
  try {
    await twenty.patchCompany(companyId, { isAutoHandled: true });
  } catch (err) {
    return { ok: false, status: 502, error: err instanceof Error ? err.message : String(err) };
  }
  await setBounce(companyId, null);
  logger.info("mailing.contact.bounce_reactivated", { companyId });
  return { ok: true };
}

/**
 * « Ne plus contacter » : ajoute l'adresse du contact à la liste d'exclusion,
 * annule ce qui est programmé, et sort une éventuelle réponse de la boîte
 * (elle est traitée). La liste bloque ensuite toute programmation ET tout
 * envoi vers cette adresse, séquence comme campagnes.
 */
export async function suppressContact(
  companyId: string,
  reason: string,
  deps: { twenty?: TwentyClient | null } = {},
): Promise<ActionResult & { cancelled?: number; value?: string }> {
  const twenty = twentyOr503(deps);
  if (!isClient(twenty)) return twenty;
  let email: string | null = null;
  try {
    email = (await twenty.getCompany(companyId))?.contactEmail?.primaryEmail ?? null;
  } catch (err) {
    return { ok: false, status: 502, error: err instanceof Error ? err.message : String(err) };
  }
  // Adresse exploitable → entrée « adresse » (qui porte aussi l'école).
  // Sinon → entrée « école » seule : la demande n'est jamais perdue, même si
  // l'adresse est corrigée plus tard dans Twenty.
  const norm = email ? normalizeSuppression(email) : null;
  const entry =
    norm?.kind === "email" ? norm : { kind: "company" as const, value: companySuppressionValue(companyId) };
  await addSuppression({ ...entry, reason: reason || "Demande du contact", companyId });
  const cancelled = await cancelPendingForCompany(companyId, "suppressed");
  await setPaused(companyId, false, null);
  logger.info("mailing.contact.suppressed", { companyId, cancelled, kind: entry.kind });
  return { ok: true, cancelled, value: entry.value };
}

// ─── Données de la boîte ────────────────────────────────────────────────────

export interface InboxRow {
  meta: CompanyMeta;
  name: string;
  email: string | null;
  twentyUrl: string | null;
}

export interface InboxData {
  replies: InboxRow[];
  manualPauses: InboxRow[];
  hardBounces: InboxRow[];
  twentyError: string | null;
}

/** Enrichit les métas avec nom/email Twenty (best-effort, en parallèle). */
export async function loadInbox(deps: { twenty?: TwentyClient | null } = {}): Promise<InboxData> {
  const [replies, manual, bounces, suppressions] = await Promise.all([
    listMeta({ paused: true, pausedReason: "reply" }),
    listMeta({ paused: true, pausedReason: "manual" }),
    listMeta({ bounceKind: "hard" }),
    listSuppressions(),
  ]);
  const isSuppressed = suppressionMatcher(suppressions);
  const twenty = deps.twenty === undefined ? twentyFromEnv() : deps.twenty;
  const ids = [...new Set([...replies, ...manual, ...bounces].map((m) => m.companyId))];
  const companies = new Map<string, TwentyCompany>();
  let twentyError: string | null = twenty ? null : "Twenty non configuré : noms et emails indisponibles.";
  if (twenty) {
    const results = await Promise.allSettled(ids.map((id) => twenty.getCompany(id)));
    results.forEach((r, i) => {
      if (r.status === "fulfilled" && r.value) companies.set(ids[i]!, r.value);
      else if (r.status === "rejected") twentyError = "Certains contacts n'ont pas pu être chargés depuis Twenty.";
    });
  }
  const row = (meta: CompanyMeta): InboxRow => {
    const c = companies.get(meta.companyId);
    return {
      meta,
      name: c?.name ?? meta.companyId,
      email: c?.contactEmail?.primaryEmail ?? null,
      twentyUrl: twentyCompanyUrl(meta.companyId),
    };
  };
  // Un contact « Ne plus contacter » n'est plus une action à traiter.
  const keep = (r: InboxRow) => !isSuppressed(r.email, r.meta.companyId);
  return {
    replies: replies.map(row).filter(keep),
    manualPauses: manual.map(row).filter(keep),
    hardBounces: bounces.slice(0, 50).map(row).filter(keep),
    twentyError,
  };
}
