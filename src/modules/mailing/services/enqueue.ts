import { logger } from "@/modules/shared/logger";
import { listBlocksByIds } from "@/modules/mailing/repositories/mail-blocks-repo";
import { getTemplateByStep } from "@/modules/mailing/repositories/mail-templates-repo";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import {
  enqueue,
  type EnqueueResult,
} from "@/modules/mailing/repositories/mail-queue-repo";
import { getOrCreateGreeting } from "@/modules/mailing/services/greeting";
import { GREETING_FALLBACK } from "@/modules/mailing/services/greeting";
import { renderSubject, renderTemplate } from "@/modules/mailing/domain/render-template";
import type { MailTemplate, SequenceStep } from "@/modules/mailing/domain/mail-templates";
import type { MailBlock } from "@/modules/mailing/domain/mail-blocks";
import type { MailQueueThreading } from "@/modules/mailing/domain/mail-queue";
import type { TwentyCompany } from "@/modules/mailing/twenty/types";
import type { AnthropicClient } from "@/modules/shared/anthropic/client";
import { findSuppressionFor } from "@/modules/mailing/repositories/suppressions-repo";
import { bareEmail } from "@/modules/mailing/domain/suppression";

// CDC-02 §5.1 — enqueue() rend le mail à l'enfilement. Ce qui est en base est
// ce qui partira. La salutation est prise du meta (cache), le snapshot fige
// { name, email, greeting } dans l'entrée.

function priorityFromStep(step: SequenceStep): 1 | 2 {
  // §6.2 : relance (step 1|2) = 1, premier contact (step 0) = 2.
  return step === 0 ? 2 : 1;
}

export interface RenderedSequenceMail {
  subject: string;
  body: string;
  threading: MailQueueThreading | null;
  priority: 1 | 2;
}

/**
 * Rendu d'un mail de séquence — PARTAGÉ entre l'enfilement réel et le mail
 * de test (/mailing/test) : ce que le test montre est ce que la séquence
 * enverrait. Throw sur erreur de rendu (placeholder inconnu…).
 */
export function renderSequenceMail(
  company: Pick<TwentyCompany, "lastMessageId" | "messageReferences">,
  step: SequenceStep,
  greeting: string,
  template: Pick<MailTemplate, "subject" | "body">,
  blocks: readonly MailBlock[],
): RenderedSequenceMail {
  const vars = { greeting };
  return {
    subject: renderSubject(template.subject, vars),
    body: renderTemplate(template.body, vars, blocks),
    threading:
      step === 0
        ? null
        : { inReplyTo: company.lastMessageId, references: company.messageReferences },
    priority: priorityFromStep(step),
  };
}

export interface EnqueueSequenceOpts {
  anthropicClient?: AnthropicClient;
}

export type EnqueueSequenceResult =
  | { ok: true; duplicate: false; entryId: string }
  | { ok: true; duplicate: true }
  | { ok: false; reason: "no_email" | "invalid_email" | "suppressed" | "no_template" | "render_error"; message: string };

/**
 * Enfile un mail de séquence pour un contact. Duplicate = abandon silencieux
 * (l'index unique { companyId, kind:'sequence', sequenceStep } garantit qu'un
 * contact ne peut pas recevoir deux fois le même step).
 *
 * Le rendu est fait ici, pas à l'envoi : le sujet et le corps stockés en base
 * sont exactement ce qui partira, même si les templates ou la salutation
 * changent entre-temps.
 */
export async function enqueueSequence(
  company: TwentyCompany,
  step: SequenceStep,
  opts: EnqueueSequenceOpts = {},
): Promise<EnqueueSequenceResult> {
  const rawEmail = company.contactEmail?.primaryEmail ?? null;
  if (!rawEmail) {
    return { ok: false, reason: "no_email", message: `contact ${company.id} sans email` };
  }
  // Une seule adresse, bien formée : c'est elle qui est vérifiée ET envoyée.
  const email = bareEmail(rawEmail);
  if (!email) {
    logger.warn("mailing.enqueue.invalid_email", { companyId: company.id, step });
    return { ok: false, reason: "invalid_email", message: `contact ${company.id} : adresse email invalide ou multiple` };
  }
  // Liste « Ne plus contacter » : vérifiée ici (programmation) ET à l'envoi.
  const suppression = await findSuppressionFor(email, company.id);
  if (suppression) {
    logger.info("mailing.enqueue.suppressed", { companyId: company.id, step, suppressionId: suppression._id });
    return { ok: false, reason: "suppressed", message: `contact ${company.id} dans « Ne plus contacter »` };
  }

  const template = await getTemplateByStep(step);
  if (!template) {
    return { ok: false, reason: "no_template", message: `template step ${step} absent` };
  }

  const [settings, blocks] = await Promise.all([
    getMailSettings(),
    listBlocksByIds(template.blockIds),
  ]);
  void settings; // les paramètres SMTP/from ne sont pas nécessaires ici.

  const greeting = await safeGreeting(company, opts);

  let rendered: RenderedSequenceMail;
  try {
    rendered = renderSequenceMail(company, step, greeting, template, blocks);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("mailing.enqueue.render_error", { companyId: company.id, step, error: msg });
    return { ok: false, reason: "render_error", message: msg };
  }
  const { subject, body, threading } = rendered;

  const res: EnqueueResult = await enqueue({
    companyId: company.id,
    kind: "sequence",
    sequenceStep: step,
    campaignId: null,
    priority: rendered.priority,
    subject,
    body,
    snapshot: { name: company.name, email, greeting },
    threading,
  });

  if (res.duplicate) {
    logger.debug("mailing.enqueue.duplicate", { companyId: company.id, step });
    return { ok: true, duplicate: true };
  }
  logger.info("mailing.enqueue.ok", { companyId: company.id, step, entryId: res.entry._id });
  return { ok: true, duplicate: false, entryId: res.entry._id };
}

async function safeGreeting(
  company: TwentyCompany,
  opts: EnqueueSequenceOpts,
): Promise<string> {
  try {
    return await getOrCreateGreeting(company.id, company.name, { client: opts.anthropicClient });
  } catch (err) {
    logger.warn("mailing.enqueue.greeting_fallback", {
      companyId: company.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return GREETING_FALLBACK;
  }
}
