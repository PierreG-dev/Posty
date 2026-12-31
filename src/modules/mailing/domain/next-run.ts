// Aperçu du prochain créneau d'envoi (page Aujourd'hui). Reproduit, en
// lecture seule, la règle de la boucle d'envoi (services/send-tick.ts) :
//   1. toutes les relances (step 1|2) partent, même au-delà du plafond ;
//   2. puis premiers mails et campagnes, dans l'ordre (priority, createdAt),
//      tant que le total envoyé dans la journée reste sous le plafond.
// Ce n'est qu'une estimation : la vérification quotidienne de 6:00 peut
// programmer d'autres mails, et un contact peut répondre d'ici là.

export interface PendingLite {
  kind: "sequence" | "campaign";
  sequenceStep: number | null;
  name: string;
}

export interface NextRunGroup {
  count: number;
  /** Quelques noms, pour donner du concret (« IFSI Lyon, CFA BTP… »). */
  sample: string[];
}

export interface NextRunPreview {
  relances: NextRunGroup;
  premiers: NextRunGroup;
  campagnes: NextRunGroup;
  total: number;
  /** Mails programmés qui resteront pour un créneau suivant (plafond atteint). */
  leftOver: number;
}

const SAMPLE = 3;

function isRelance(e: PendingLite): boolean {
  return e.kind === "sequence" && (e.sequenceStep === 1 || e.sequenceStep === 2);
}

/**
 * @param pending entrées `pending` (hors tests) triées comme la boucle d'envoi
 * @param alreadySent envois réels déjà comptés le jour du créneau
 */
export function previewNextRun(pending: readonly PendingLite[], dailyCap: number, alreadySent: number): NextRunPreview {
  const group = (): NextRunGroup => ({ count: 0, sample: [] });
  const out = { relances: group(), premiers: group(), campagnes: group() };
  const add = (g: NextRunGroup, name: string) => {
    g.count++;
    if (g.sample.length < SAMPLE) g.sample.push(name);
  };

  let sent = alreadySent;
  for (const e of pending) {
    if (!isRelance(e)) continue;
    add(out.relances, e.name);
    sent++;
  }
  let leftOver = 0;
  for (const e of pending) {
    if (isRelance(e)) continue;
    if (sent >= dailyCap) {
      leftOver++;
      continue;
    }
    add(e.kind === "campaign" ? out.campagnes : out.premiers, e.name);
    sent++;
  }
  return { ...out, total: out.relances.count + out.premiers.count + out.campagnes.count, leftOver };
}
