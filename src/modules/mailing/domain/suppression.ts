import { z } from "zod";

// Liste « Ne plus contacter » (opt-out / exclusion). Une entrée vise soit une
// adresse exacte (« contact@ecole.fr »), soit un domaine entier
// (« @ecole.fr » : toutes ses adresses). Vérifiée à la programmation ET juste
// avant l'envoi : une entrée ajoutée après la programmation bloque quand même
// le mail. Les mails de test (envoyés à l'utilisateur) ne sont pas concernés.

export const SUPPRESSION_KINDS = ["email", "domain"] as const;
export type SuppressionKind = (typeof SUPPRESSION_KINDS)[number];

export interface Suppression {
  _id: string;
  kind: SuppressionKind;
  /** Normalisé : « contact@ecole.fr » ou « @ecole.fr ». */
  value: string;
  reason: string;
  companyId: string | null;
  createdAt: Date;
}

export const suppressionInputSchema = z.object({
  value: z.string().trim().min(3).max(254),
  reason: z.string().trim().max(200).default(""),
  companyId: z.string().min(1).nullable().default(null),
});
export type SuppressionInput = z.infer<typeof suppressionInputSchema>;

const DOMAIN_RE = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function domainOf(email: string): string | null {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(at + 1) : null;
}

/**
 * « Contact@Ecole.fr » → adresse ; « @ecole.fr » ou « ecole.fr » → domaine.
 * Null si la saisie n'est ni l'une ni l'autre.
 */
export function normalizeSuppression(raw: string): { kind: SuppressionKind; value: string } | null {
  const v = raw.trim().toLowerCase();
  if (v.startsWith("@")) {
    const d = v.slice(1);
    return DOMAIN_RE.test(d) ? { kind: "domain", value: `@${d}` } : null;
  }
  if (v.includes("@")) {
    const d = domainOf(v);
    const local = v.slice(0, v.lastIndexOf("@"));
    return d && local.length > 0 && !/\s/.test(local) && DOMAIN_RE.test(d) ? { kind: "email", value: v } : null;
  }
  return DOMAIN_RE.test(v) ? { kind: "domain", value: `@${v}` } : null;
}

/** Valeurs à chercher pour une adresse : elle-même et son domaine. */
export function suppressionKeysFor(email: string): string[] {
  const e = email.trim().toLowerCase();
  const d = domainOf(e);
  return d ? [e, `@${d}`] : [e];
}

/** Matcher en mémoire (listes, campagnes) ; la liste est petite. */
export function suppressionMatcher(list: readonly Pick<Suppression, "value">[]): (email: string | null | undefined) => boolean {
  const set = new Set(list.map((s) => s.value));
  return (email) => (email ? suppressionKeysFor(email).some((k) => set.has(k)) : false);
}
