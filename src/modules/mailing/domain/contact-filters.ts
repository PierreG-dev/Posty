import type { CompanyStatus } from "@/modules/mailing/twenty/types";

// Filtres de la page Contacts, lus depuis l'URL (?q=&statut=&etat=) :
// liens partageables, et pilotage direct par un agent navigateur.

export type StateFilter = "ALL" | "AUTO" | "MANUAL" | "PAUSED" | "BOUNCE" | "QUEUED";

export interface ContactFilters {
  q: string;
  status: CompanyStatus | "ALL";
  state: StateFilter;
}

const STATUSES: ReadonlyArray<CompanyStatus | "ALL"> = ["ALL", "PROSPECT", "CLIENT", "PARTENAIRE"];
const STATES: readonly StateFilter[] = ["ALL", "AUTO", "MANUAL", "PAUSED", "BOUNCE", "QUEUED"];

/** Filtres lus depuis l'URL (?q=&statut=&etat=) — liens partageables / agents. */
export function parseContactFilters(sp: Record<string, string | undefined>): ContactFilters {
  const status = (sp.statut ?? "ALL").toUpperCase();
  const state = (sp.etat ?? "ALL").toUpperCase();
  return {
    q: sp.q ?? "",
    status: (STATUSES as readonly string[]).includes(status) ? (status as CompanyStatus | "ALL") : "ALL",
    state: (STATES as readonly string[]).includes(state) ? (state as StateFilter) : "ALL",
  };
}
