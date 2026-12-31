import { formatParis } from "@/modules/shared/luxon";
import type { CompanyMeta } from "./company-meta";
import type { TwentyCompany } from "../twenty/types";
import { BOUNCE_LABEL, stepLabel } from "./labels";

// Où en est une école, en UNE phrase (colonne « État » de /mailing/contacts).
// Remplace la pile de badges (statut, auto/manuel, en file, pause, bounce).
// L'ordre des tests reflète ce qui bloque l'envoi en premier.

export type ContactTone = "failed" | "accent" | "queued" | "scheduled" | "published" | "draft" | "neutral";

export interface ContactStatus {
  text: string;
  tone: ContactTone;
  /** Glyphe court, purement décoratif (le texte se suffit). */
  icon: "✕" | "✉" | "⏸" | "●" | "◷" | "✓" | "–";
}

export type ContactStatusInput = Pick<TwentyCompany, "status" | "isAutoHandled" | "followupCount" | "nextFollowupAt"> & {
  meta: Pick<CompanyMeta, "paused" | "pausedReason" | "pausedAt" | "bounce" | "lastReply"> | null;
  /** Mail programmé (pending/sending) : « Relance 1 », « Campagne »… */
  queued: string | null;
  /** Adresse ou domaine dans « Ne plus contacter ». */
  suppressed?: boolean;
};

const day = (d: Date | string) => formatParis(typeof d === "string" ? new Date(d) : d, "dd/LL");

export function contactStatus(c: ContactStatusInput): ContactStatus {
  const m = c.meta;
  if (c.suppressed) return { text: "Ne plus contacter", tone: "failed", icon: "✕" };
  if (m?.bounce?.kind === "hard") return { text: BOUNCE_LABEL.hard, tone: "failed", icon: "✕" };
  if (m?.paused && m.pausedReason === "reply") {
    const at = m.lastReply?.at ?? m.pausedAt;
    return { text: at ? `A répondu le ${day(at)}` : "A répondu", tone: "accent", icon: "✉" };
  }
  if (m?.paused) return { text: "Suspendu à la main", tone: "draft", icon: "⏸" };
  if (c.status === "CLIENT") return { text: "Client", tone: "published", icon: "✓" };
  if (c.status === "PARTENAIRE") return { text: "Partenaire (pas de séquence)", tone: "neutral", icon: "–" };
  if (c.queued) return { text: `${c.queued} programmé`, tone: "queued", icon: "●" };
  if (!c.isAutoHandled) return { text: "Suivi manuel (pas de séquence)", tone: "neutral", icon: "–" };
  if (c.followupCount >= 3) return { text: "Séquence terminée, sans réponse", tone: "neutral", icon: "–" };
  if (c.nextFollowupAt && new Date(c.nextFollowupAt).getTime() > Date.now()) {
    return { text: `${stepLabel(c.followupCount)} prévu à partir du ${day(c.nextFollowupAt)}`, tone: "scheduled", icon: "◷" };
  }
  return { text: `${stepLabel(c.followupCount)} à programmer (vérification de 6:00)`, tone: "scheduled", icon: "◷" };
}

/** « 02/01 · Premier mail » d'après Twenty (dernier envoi de la séquence). */
export function lastMailLabel(c: Pick<TwentyCompany, "followupCount" | "lastContactedAt">): string | null {
  if (!c.lastContactedAt || c.followupCount < 1) return null;
  return `${day(c.lastContactedAt)} · ${stepLabel(Math.min(c.followupCount, 3) - 1)}`;
}

export function softBounceNote(meta: Pick<CompanyMeta, "bounce"> | null): string | null {
  if (meta?.bounce?.kind !== "soft") return null;
  return meta.bounce.count > 1 ? `${meta.bounce.count} rejets temporaires` : "1 rejet temporaire";
}
