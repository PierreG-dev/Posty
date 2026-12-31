import { z } from "zod";
import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";

// Périodes sans envoi (vacances scolaires, ponts…). Les dates sont des jours
// calendaires en Europe/Paris, bornes INCLUSES. Pendant une période, aucun
// créneau ne s'ouvre : les mails programmés attendent et partent au premier
// créneau qui suit (les relances sont donc décalées d'autant).

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const blackoutSchema = z
  .object({
    from: z.string().regex(ISO_DAY, "AAAA-MM-JJ attendu"),
    to: z.string().regex(ISO_DAY, "AAAA-MM-JJ attendu"),
    label: z.string().trim().max(80).default(""),
  })
  .refine((b) => DateTime.fromISO(b.from).isValid && DateTime.fromISO(b.to).isValid, { message: "Date invalide" })
  .refine((b) => b.to >= b.from, { message: "La fin doit être après le début" });
export type Blackout = z.infer<typeof blackoutSchema>;

export const blackoutsSchema = z.array(blackoutSchema).max(50);

/** La période qui contient ce jour (Paris), ou null. */
export function blackoutOn(day: DateTime | Date, blackouts: readonly Blackout[]): Blackout | null {
  const d = (day instanceof Date ? DateTime.fromJSDate(day) : day).setZone(PARIS).toISODate();
  if (!d) return null;
  return blackouts.find((b) => b.from <= d && d <= b.to) ?? null;
}

/** Périodes en cours ou à venir, triées (affichage). */
export function upcomingBlackouts(now: Date, blackouts: readonly Blackout[]): Blackout[] {
  const today = DateTime.fromJSDate(now).setZone(PARIS).toISODate() ?? "";
  return blackouts.filter((b) => b.to >= today).sort((a, b) => a.from.localeCompare(b.from));
}

/** « du 19/12 au 04/01 » */
export function blackoutRangeLabel(b: Blackout): string {
  const f = (s: string) => DateTime.fromISO(s, { zone: PARIS }).toFormat("dd/LL");
  return b.from === b.to ? `le ${f(b.from)}` : `du ${f(b.from)} au ${f(b.to)}`;
}
