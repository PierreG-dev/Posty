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
