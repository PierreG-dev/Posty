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

// Aperçu depuis l'éditeur de séquence : le mail tel qu'il est À L'ÉCRAN
// (brouillon non enregistré), rendu pour un vrai contact avec la vraie
// signature. Aperçu seul : jamais accepté par l'envoi de test.
export const draftTemplateSchema = z.object({
  subject: z.string().max(200),
  body: z.string(),
  blockIds: z.array(z.string()).default([]),
});
export type DraftTemplate = z.infer<typeof draftTemplateSchema>;

export const testMailPreviewInputSchema = testMailInputSchema.extend({
  // L'aperçu n'envoie rien : l'adresse n'est pas nécessaire.
  to: z.string().trim().email().optional(),
  draftTemplate: draftTemplateSchema.optional(),
});
export type TestMailPreviewInput = z.infer<typeof testMailPreviewInputSchema>;

export type GreetingSource = "override" | "cache" | "generated" | "fallback";

export const TEST_SUBJECT_PREFIX = "[TEST] ";
