import { z } from "zod";

// Mail de test (/mailing/test) : un mail de séquence ou de campagne, rendu
// pour un vrai contact (salutation, threading), envoyé à une adresse choisie
// en passant par le pipeline réel (queue → SMTP → mail_log → archive IMAP).
// Jamais de PATCH Twenty, jamais compté dans le quota, les stats ni le
// matching réponses/bounces (drapeau `test`).

export const testMailSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sequence"), step: z.union([z.literal(0), z.literal(1), z.literal(2)]) }),
  z.object({ kind: z.literal("campaign"), campaignId: z.string().min(1) }),
]);
export type TestMailSource = z.infer<typeof testMailSourceSchema>;

export const testMailInputSchema = z.object({
  source: testMailSourceSchema,
  // Contact Twenty qui sert de modèle (nom, salutation, threading). Null =
  // aucun contact : salutation saisie ou « Bonjour, ».
  companyId: z.string().min(1).nullable().default(null),
  // Salutation imposée (prioritaire sur celle du contact).
  greeting: z.string().trim().max(300).nullable().default(null),
  to: z.string().trim().email(),
  // Préfixe « [TEST] » dans le sujet — pour repérer le mail dans la boîte.
  subjectPrefix: z.boolean().default(true),
  // false (défaut) : envoi SMTP réel même si dryRun est actif.
  respectDryRun: z.boolean().default(false),
});
export type TestMailInput = z.infer<typeof testMailInputSchema>;

export type GreetingSource = "override" | "cache" | "generated" | "fallback";

export const TEST_SUBJECT_PREFIX = "[TEST] ";
