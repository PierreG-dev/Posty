import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";
import type { SendDay } from "./mail-settings";
import { blackoutOn, type Blackout } from "./blackout";

/**
 * Prochain créneau d'envoi strictement après `now` (zone Paris), ou null.
 * Les jours compris dans une période sans envoi sont sautés.
 */
export function computeNextSlot(sendDays: readonly SendDay[], now: Date, blackouts: readonly Blackout[] = []): DateTime | null {
  const nowP = DateTime.fromJSDate(now).setZone(PARIS);
  // 400 jours : une période sans envoi peut couvrir tout l'été.
  for (let offset = 0; offset < 400; offset++) {
    const day = nowP.plus({ days: offset });
    if (blackouts.length > 0 && blackoutOn(day, blackouts)) continue;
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
  blackouts?: readonly Blackout[];
}): CampaignEstimate {
  const empty = { start: null, end: null, sendDays: 0 };
  if (o.count <= 0 || o.dailyCap <= 0 || o.sendDays.length === 0) return empty;
  const nowP = DateTime.fromJSDate(o.now).setZone(PARIS);
  let done = 0;
  let start: DateTime | null = null;
  let days = 0;
  for (let offset = 0; offset < 3 * 366; offset++) {
    const day = nowP.plus({ days: offset }).startOf("day");
    if (o.blackouts && o.blackouts.length > 0 && blackoutOn(day, o.blackouts)) continue;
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
