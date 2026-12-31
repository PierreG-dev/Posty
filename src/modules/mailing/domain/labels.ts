import type { MailQueueStatus } from "./mail-queue";
import type { BounceKind } from "./company-meta";
import type { CompanyStatus } from "../twenty/types";

// Lexique métier : SEULE source des libellés affichés. Le code garde ses noms
// techniques (step, dryRun, pending, isAutoHandled…) ; l'écran parle de
// « premier mail », « mode simulation », « programmé », « suivi manuel ».
// Le terme technique reste disponible en infobulle (TECH_TERM) et dans le
// glossaire de /mailing/guide.

export const STEP_LABEL = ["Premier mail", "Relance 1", "Relance 2"] as const;

export function stepLabel(step: number | null | undefined): string {
  return STEP_LABEL[step ?? -1] ?? `Mail ${String(step)}`;
}

/** « Premier mail », « Relance 2 », « Campagne Rentrée 2027 »… */
export function mailKindLabel(kind: "sequence" | "campaign", step: number | null | undefined, campaignName?: string | null): string {
  if (kind === "sequence") return stepLabel(step);
  return campaignName ? `Campagne « ${campaignName} »` : "Campagne";
}

export const QUEUE_STATUS_LABEL: Record<MailQueueStatus, string> = {
  pending: "Programmé",
  sending: "En cours",
  sent: "Envoyé",
  failed: "Échec",
  cancelled: "Annulé",
};

export const COMPANY_STATUS_LABEL: Record<CompanyStatus, string> = {
  PROSPECT: "Prospect",
  CLIENT: "Client",
  PARTENAIRE: "Partenaire",
};

export function handlingLabel(isAutoHandled: boolean): string {
  return isAutoHandled ? "Suivi automatique" : "Suivi manuel";
}

export const BOUNCE_LABEL: Record<BounceKind, string> = {
  hard: "Adresse invalide",
  soft: "Rejet temporaire",
};

export const MODE_LABEL = {
  dryRun: "Mode simulation",
  dryRunHint: "aucun mail réel ne part, Twenty n'est pas modifié",
  paused: "Envois suspendus",
  pausedHint: "plus aucun mail ne part, ce qui est programmé est conservé",
  live: "Envois réels",
} as const;

export const SETTING_LABEL = {
  dailyCap: "Mails max par jour",
  jitter: "Écart aléatoire entre deux mails",
} as const;

export const INTERRUPTED_HINT = "Envoi interrompu, peut-être parti : vérifier avant de relancer";

/** Terme technique correspondant, pour les infobulles (`title`). */
export const TECH_TERM = {
  dryRun: "dryRun",
  paused: "paused (arrêt d'urgence)",
  handling: "isAutoHandled (Twenty)",
  dailyCap: "dailyCap",
  jitter: "jitter",
  hardBounce: "hard bounce",
} as const;

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n > 1 ? many : one}`;
}
