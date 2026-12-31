import type { MailQueueStatus } from "./mail-queue";

// Page « Envois » (/mailing/envois) : réunit l'ancienne File (ce qui va
// partir, mail_queue) et l'ancien Journal (ce qui est parti, mail_log).
// Tout l'état est dans l'URL (pilotable par un agent navigateur). Les
// anciennes URLs /mailing/queue et /mailing/log redirigent ici : elles sont
// encore dans d'anciennes notifs Pushover.

export const ENVOIS_VUES = ["programmes", "en-cours", "envoyes", "echecs", "annules"] as const;
export type EnvoisVue = (typeof ENVOIS_VUES)[number];

/** Statut mail_queue d'une vue ; `envoyes` lit mail_log (source du quota). */
export const VUE_STATUS: Record<Exclude<EnvoisVue, "envoyes">, MailQueueStatus> = {
  programmes: "pending",
  "en-cours": "sending",
  echecs: "failed",
  annules: "cancelled",
};

export const VUE_LABEL: Record<EnvoisVue, string> = {
  programmes: "Programmés",
  "en-cours": "En cours",
  envoyes: "Envoyés",
  echecs: "Échecs",
  annules: "Annulés",
};

export const ENVOI_TYPES = ["sequence", "premier", "relance1", "relance2", "campagne"] as const;
export type EnvoiType = (typeof ENVOI_TYPES)[number];

export const TYPE_LABEL: Record<EnvoiType, string> = {
  sequence: "Séquence (tous les mails)",
  premier: "Premier mail",
  relance1: "Relance 1",
  relance2: "Relance 2",
  campagne: "Campagnes",
};

export function typeFilter(type: EnvoiType | null): { kind?: "sequence" | "campaign"; step?: number } {
  switch (type) {
    case "sequence":
      return { kind: "sequence" };
    case "premier":
      return { kind: "sequence", step: 0 };
    case "relance1":
      return { kind: "sequence", step: 1 };
    case "relance2":
      return { kind: "sequence", step: 2 };
    case "campagne":
      return { kind: "campaign" };
    default:
      return {};
  }
}

export interface EnvoisParams {
  vue: EnvoisVue;
  type: EnvoiType | null;
  q: string;
  page: number;
  /** Vue « envoyés » : inclure les mails de test / simulés ; seulement les non archivés IMAP. */
  tests: boolean;
  simulation: boolean;
  nonArchives: boolean;
}

type SP = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function oneOf<T extends string>(list: readonly T[], v: string | undefined): T | null {
  return (list as readonly string[]).includes(v ?? "") ? (v as T) : null;
}

export function parseEnvoisParams(sp: SP): EnvoisParams {
  return {
    vue: oneOf(ENVOIS_VUES, one(sp.vue)) ?? "programmes",
    type: oneOf(ENVOI_TYPES, one(sp.type)),
    q: one(sp.q)?.trim() ?? "",
    page: Math.max(Math.floor(Number(one(sp.page))) || 1, 1),
    tests: one(sp.tests) === "1",
    simulation: one(sp.simulation) === "1",
    nonArchives: one(sp["non-archives"]) === "1",
  };
}

/** URL canonique ; les valeurs par défaut sont omises. */
export function envoisHref(p: Partial<EnvoisParams>): string {
  const s = new URLSearchParams();
  if (p.vue && p.vue !== "programmes") s.set("vue", p.vue);
  if (p.type) s.set("type", p.type);
  if (p.q) s.set("q", p.q);
  if (p.page && p.page > 1) s.set("page", String(p.page));
  if (p.vue === "envoyes") {
    if (p.tests) s.set("tests", "1");
    if (p.simulation) s.set("simulation", "1");
    if (p.nonArchives) s.set("non-archives", "1");
  }
  const qs = s.toString();
  return qs ? `/mailing/envois?${qs}` : "/mailing/envois";
}

const LEGACY_STATUS_VUE: Record<string, EnvoisVue> = {
  pending: "programmes",
  sending: "en-cours",
  sent: "envoyes",
  failed: "echecs",
  cancelled: "annules",
};

const LEGACY_KIND_TYPE: Record<string, EnvoiType> = {
  sequence: "sequence",
  seq0: "premier",
  seq1: "relance1",
  seq2: "relance2",
  campaign: "campagne",
};

function legacyPage(sp: SP): number | undefined {
  const n = Math.floor(Number(one(sp.page)));
  return n > 1 ? n : undefined;
}

/** /mailing/queue?status=failed&q=x → /mailing/envois?vue=echecs&q=x */
export function legacyQueueHref(sp: SP): string {
  return envoisHref({
    vue: LEGACY_STATUS_VUE[one(sp.status) ?? ""] ?? "programmes",
    type: LEGACY_KIND_TYPE[one(sp.kind) ?? ""] ?? null,
    q: one(sp.q)?.trim() ?? "",
    page: legacyPage(sp),
  });
}

/** /mailing/log?kind=seq0&dryrun=1 → /mailing/envois?vue=envoyes&type=premier&simulation=1 */
export function legacyLogHref(sp: SP): string {
  return envoisHref({
    vue: "envoyes",
    type: LEGACY_KIND_TYPE[one(sp.kind) ?? ""] ?? null,
    q: one(sp.q)?.trim() ?? "",
    page: legacyPage(sp),
    tests: one(sp.tests) === "1",
    simulation: one(sp.dryrun) === "1",
    nonArchives: one(sp.unarchived) === "1",
  });
}
