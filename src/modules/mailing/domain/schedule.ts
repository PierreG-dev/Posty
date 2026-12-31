import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";
import type { SendDay } from "./mail-settings";

/** Prochain créneau d'envoi strictement après `now` (zone Paris), ou null. */
export function computeNextSlot(sendDays: readonly SendDay[], now: Date): DateTime | null {
  const nowP = DateTime.fromJSDate(now).setZone(PARIS);
  for (let offset = 0; offset < 8; offset++) {
    const day = nowP.plus({ days: offset });
    let best: DateTime | null = null;
    for (const s of sendDays) {
      if (s.dayOfWeek !== day.weekday) continue;
      const [h, m] = s.time.split(":").map(Number);
      const candidate = day.set({ hour: h ?? 0, minute: m ?? 0, second: 0, millisecond: 0 });
      if (candidate <= nowP) continue;
      if (!best || candidate < best) best = candidate;
    }
    if (best) return best;
  }
  return null;
}

export interface CampaignEstimate {
  /** Jour (Paris) où partira le 1er mail de la campagne. */
  start: DateTime | null;
  /** Jour (Paris) où partira le dernier. */
  end: DateTime | null;
  /** Nombre de jours d'envoi nécessaires (start → end inclus). */
  sendDays: number;
}

/**
 * Estimation de la durée d'une campagne : `dailyCap` mails par jour d'envoi,
 * derrière les `ahead` mails déjà programmés (séquence + autres campagnes).
 * C'est un MINIMUM : la vérification de 6:00 programme chaque jour de
 * nouveaux mails de séquence, qui passent avant les campagnes.
 */
export function estimateCampaign(o: {
  count: number;
  ahead: number;
  dailyCap: number;
  sendDays: readonly SendDay[];
  now: Date;
}): CampaignEstimate {
  const empty = { start: null, end: null, sendDays: 0 };
  if (o.count <= 0 || o.dailyCap <= 0 || o.sendDays.length === 0) return empty;
  const nowP = DateTime.fromJSDate(o.now).setZone(PARIS);
  let done = 0;
  let start: DateTime | null = null;
  let days = 0;
  for (let offset = 0; offset < 3 * 366; offset++) {
    const day = nowP.plus({ days: offset }).startOf("day");
    const hasSlot = o.sendDays.some((s) => {
      if (s.dayOfWeek !== day.weekday) return false;
      const [h, m] = s.time.split(":").map(Number);
      return day.set({ hour: h ?? 0, minute: m ?? 0 }) > nowP;
    });
    if (!hasSlot) continue;
    done += o.dailyCap;
    if (!start && done > o.ahead) start = day;
    if (start) days++;
    if (done >= o.ahead + o.count) return { start, end: day, sendDays: days };
  }
  return { start, end: null, sendDays: days };
}
