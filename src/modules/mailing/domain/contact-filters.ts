import type { CompanyStatus } from "@/modules/mailing/twenty/types";

// Filtres de la page Contacts, lus depuis l'URL (?q=&statut=&etat=&fiche=) :
// liens partageables, et pilotage direct par un agent navigateur.

export type StateFilter = "ALL" | "AUTO" | "MANUAL" | "PAUSED" | "BOUNCE" | "QUEUED";

export interface ContactFilters {
  q: string;
  status: CompanyStatus | "ALL";
  state: StateFilter;
  /** Fiche ouverte (companyId Twenty), null = aucune. */
  fiche: string | null;
}

const STATUSES: ReadonlyArray<CompanyStatus | "ALL"> = ["ALL", "PROSPECT", "CLIENT", "PARTENAIRE"];
const STATES: readonly StateFilter[] = ["ALL", "AUTO", "MANUAL", "PAUSED", "BOUNCE", "QUEUED"];

/** Filtres lus depuis l'URL (?q=&statut=&etat=&fiche=) — liens partageables / agents. */
export function parseContactFilters(sp: Record<string, string | undefined>): ContactFilters {
  const status = (sp.statut ?? "ALL").toUpperCase();
  const state = (sp.etat ?? "ALL").toUpperCase();
  return {
    q: sp.q ?? "",
    status: (STATUSES as readonly string[]).includes(status) ? (status as CompanyStatus | "ALL") : "ALL",
    state: (STATES as readonly string[]).includes(state) ? (state as StateFilter) : "ALL",
    fiche: sp.fiche?.trim() || null,
  };
}

/** URL canonique de la page Contacts ; valeurs par défaut omises. */
export function contactsHref(f: ContactFilters): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.status !== "ALL") p.set("statut", f.status);
  if (f.state !== "ALL") p.set("etat", f.state);
  if (f.fiche) p.set("fiche", f.fiche);
  const s = p.toString();
  return s ? `/mailing/contacts?${s}` : "/mailing/contacts";
}
