import type { MailSettings } from "./mail-settings";

// Rythme d'envoi (réglages de la séquence) et son résumé lisible, affiché
// replié dans /mailing/sequence.

export type Cadence = Pick<MailSettings, "sendDays" | "dailyCap" | "jitter" | "sequence">;

const DAYS_FR = ["", "lun", "mar", "mer", "jeu", "ven", "sam", "dim"];

/** « 15 mails max/jour · mar 10:30, jeu 10:30 · écart 30–90 s » */
export function cadenceSummary(c: Cadence): string {
  const days = [...c.sendDays]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.time.localeCompare(b.time))
    .map((d) => `${DAYS_FR[d.dayOfWeek] ?? "?"} ${d.time}`)
    .join(", ");
  return `${c.dailyCap} mails max/jour · ${days || "aucune heure d'envoi"} · écart ${c.jitter.minSeconds}–${c.jitter.maxSeconds} s`;
}
