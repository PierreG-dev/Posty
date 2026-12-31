// Checklist « Pour démarrer » (page Aujourd'hui) : visible tant qu'une étape
// manque. Calculée uniquement à partir de l'état existant (tests de connexion
// mémorisés, réglages, journal des tests) — rien à cocher à la main.

export const CONNECTION_KINDS = ["smtp", "imap", "twenty"] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];

export interface ConnectionCheck {
  ok: boolean;
  at: Date;
  detail: string;
}

export interface SetupStep {
  id: "smtp" | "imap" | "twenty" | "signature" | "test" | "live";
  label: string;
  done: boolean;
  href: string;
}

export interface SetupInput {
  checks: Partial<Record<ConnectionKind, ConnectionCheck>>;
  signatureEnabled: boolean;
  testMailSent: boolean;
  dryRun: boolean;
}

export function setupSteps(i: SetupInput): SetupStep[] {
  return [
    { id: "smtp", label: "Envoi (SMTP) testé", done: i.checks.smtp?.ok === true, href: "/mailing/settings?onglet=smtp" },
    { id: "imap", label: "Réception (IMAP) testée", done: i.checks.imap?.ok === true, href: "/mailing/settings?onglet=imap" },
    { id: "twenty", label: "Twenty connecté", done: i.checks.twenty?.ok === true, href: "/mailing/settings?onglet=twenty" },
    { id: "signature", label: "Signature activée", done: i.signatureEnabled, href: "/mailing/settings?onglet=signature" },
    { id: "test", label: "Un mail de test reçu", done: i.testMailSent, href: "/mailing/test" },
    { id: "live", label: "Mode simulation quitté", done: !i.dryRun, href: "/mailing" },
  ];
}
