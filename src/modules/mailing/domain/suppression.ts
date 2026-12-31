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

// Partie locale « simple » (RFC 5322 dot-atom) : refuse virgules, chevrons,
// espaces, @ multiples — une adresse composite (« a@x.fr,b@y.fr ») ne doit
// jamais passer : le SMTP l'enverrait à plusieurs destinataires alors que la
// vérification n'en verrait qu'un.
const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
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
    return d && local.length <= 64 && LOCAL_RE.test(local) && DOMAIN_RE.test(d) ? { kind: "email", value: v } : null;
  }
  return DOMAIN_RE.test(v) ? { kind: "domain", value: `@${v}` } : null;
}

/** Adresse unique et bien formée, normalisée ; null sinon (composite, nom affiché…). */
export function bareEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = normalizeSuppression(raw);
  return n?.kind === "email" ? n.value : null;
}

/** Valeurs à chercher pour une adresse : elle-même et son domaine. */
export function suppressionKeysFor(email: string): string[] {
  const e = email.trim().toLowerCase();
  const d = domainOf(e);
  return d ? [e, `@${d}`] : [e];
}

/**
 * Matcher en mémoire (listes, campagnes) ; la liste est petite. Une école
 * exclue le reste même si son adresse change dans Twenty (companyId).
 */
export function suppressionMatcher(
  list: readonly (Pick<Suppression, "value"> & { companyId?: string | null })[],
): (email: string | null | undefined, companyId?: string | null) => boolean {
  const values = new Set(list.map((s) => s.value));
  const companies = new Set(list.map((s) => s.companyId).filter((c): c is string => Boolean(c)));
  return (email, companyId) =>
    (companyId ? companies.has(companyId) : false) || (email ? suppressionKeysFor(email).some((k) => values.has(k)) : false);
}
