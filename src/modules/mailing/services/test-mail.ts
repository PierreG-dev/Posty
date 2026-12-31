import { logger } from "@/modules/shared/logger";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { getTemplateByStep } from "@/modules/mailing/repositories/mail-templates-repo";
import { listBlocksByIds } from "@/modules/mailing/repositories/mail-blocks-repo";
import { getCampaign } from "@/modules/mailing/repositories/campaigns-repo";
import { getMeta } from "@/modules/mailing/repositories/company-meta-repo";
import { getQueueEntry, insertTestEntry } from "@/modules/mailing/repositories/mail-queue-repo";
import { findLogByQueueId } from "@/modules/mailing/repositories/mail-log-repo";
import { twentyFromEnv } from "@/modules/mailing/twenty";
import type { TwentyClient, TwentyCompany } from "@/modules/mailing/twenty/types";
import { composeMessage } from "@/modules/mailing/domain/signature";
import {
  TEST_SUBJECT_PREFIX,
  type DraftTemplate,
  type GreetingSource,
  type TestMailInput,
} from "@/modules/mailing/domain/test-mail";
import type { MailQueueKind, MailQueuePriority, MailQueueThreading } from "@/modules/mailing/domain/mail-queue";
import { stepLabel } from "@/modules/mailing/domain/labels";
import { renderSequenceMail } from "./enqueue";
import { renderCampaignBody } from "./campaigns-render";
import { generateGreeting, GREETING_FALLBACK } from "./greeting";
import { processEntry } from "./send-tick";
import { createDryRunClient, createNodemailerClient, type SmtpClient } from "./smtp";
import { createImapflowClient, type ImapClient } from "./imap";

// Mail de test (/mailing/test). Deux temps :
//   buildTestMail  — rendu seul, AUCUNE écriture (aperçu) ;
//   sendTestMail   — rendu + entrée mail_queue `test` + processEntry (le même
//                    chemin que la boucle d'envoi : SMTP, signature, mail_log,
//                    archive IMAP). Twenty n'est jamais patché.

export interface TestMailPreview {
  subject: string;
  body: string; // corps tel que stocké en file (texte, sans signature)
  text: string; // partie texte réellement envoyée (avec signature)
  html: string | null; // partie HTML (signature active)
  greeting: string;
  greetingSource: GreetingSource;
  companyName: string | null;
  kind: MailQueueKind;
  sequenceStep: number | null;
  campaignId: string | null;
  priority: MailQueuePriority;
  threading: MailQueueThreading | null;
  willSendForReal: boolean;
}

export type BuildError =
  | { ok: false; reason: "no_template" | "campaign_not_found" | "company_not_found" | "no_twenty" | "render_error"; message: string };

export interface TestMailDeps {
  twenty?: TwentyClient | null;
  smtp?: SmtpClient;
  imap?: ImapClient | null;
  /** Génération de salutation (Anthropic) — injectable en test. */
  generate?: (name: string) => Promise<string>;
}

async function resolveCompany(
  companyId: string | null,
  deps: TestMailDeps,
): Promise<{ ok: true; company: TwentyCompany | null } | BuildError> {
  if (!companyId) return { ok: true, company: null };
  const twenty = deps.twenty === undefined ? twentyFromEnv() : deps.twenty;
  if (!twenty) return { ok: false, reason: "no_twenty", message: "Twenty non configuré" };
  const company = await twenty.getCompany(companyId);
  if (!company) return { ok: false, reason: "company_not_found", message: `Contact ${companyId} introuvable dans Twenty` };
  return { ok: true, company };
}

/**
 * Salutation : imposée > cache company_meta > générée À LA VOLÉE (non
 * persistée : un test ne doit pas écrire la salutation d'un vrai contact) >
 * fallback.
 */
async function resolveGreeting(
  input: Pick<TestMailInput, "greeting">,
  company: TwentyCompany | null,
  deps: TestMailDeps,
): Promise<{ greeting: string; source: GreetingSource }> {
  if (input.greeting) return { greeting: input.greeting, source: "override" };
  if (!company) return { greeting: GREETING_FALLBACK, source: "fallback" };
  const meta = await getMeta(company.id);
  if (meta?.greeting) return { greeting: meta.greeting, source: "cache" };
  const generated = await (deps.generate ?? generateGreeting)(company.name);
  return generated === GREETING_FALLBACK
    ? { greeting: generated, source: "fallback" }
    : { greeting: generated, source: "generated" };
}

/** Ce qu'il faut pour rendre un mail ; `to` ne sert qu'à l'envoi. */
export type BuildTestMailInput = Omit<TestMailInput, "to"> & { to?: string; draftTemplate?: DraftTemplate };

export async function buildTestMail(
  input: BuildTestMailInput,
  deps: TestMailDeps = {},
): Promise<({ ok: true } & TestMailPreview) | BuildError> {
  const resolved = await resolveCompany(input.companyId, deps);
  if (!resolved.ok) return resolved;
  const { company } = resolved;
  const [settings, greetingRes] = await Promise.all([getMailSettings(), resolveGreeting(input, company, deps)]);
  const { greeting, source: greetingSource } = greetingRes;

  let subject: string;
  let body: string;
  let threading: MailQueueThreading | null = null;
  let priority: MailQueuePriority;
  let sequenceStep: number | null = null;
  let campaignId: string | null = null;

  try {
    if (input.source.kind === "sequence") {
      const template = input.draftTemplate ?? (await getTemplateByStep(input.source.step));
      if (!template) {
        return { ok: false, reason: "no_template", message: `Aucun mail enregistré pour « ${stepLabel(input.source.step)} » (page Séquence)` };
      }
      const blocks = await listBlocksByIds(template.blockIds);
      const r = renderSequenceMail(
        company ?? { lastMessageId: null, messageReferences: null },
        input.source.step,
        greeting,
        template,
        blocks,
      );
      ({ subject, body, threading, priority } = r);
      sequenceStep = input.source.step;
    } else {
      const campaign = await getCampaign(input.source.campaignId);
      if (!campaign) return { ok: false, reason: "campaign_not_found", message: "Campagne introuvable" };
      const blocks = await listBlocksByIds(campaign.blockIds);
      subject = campaign.subject;
      body = renderCampaignBody({ greeting, body: campaign.body, blocks });
      priority = 3;
      campaignId = campaign._id;
    }
  } catch (err) {
    return { ok: false, reason: "render_error", message: err instanceof Error ? err.message : String(err) };
  }

  if (input.subjectPrefix) subject = `${TEST_SUBJECT_PREFIX}${subject}`;
  const composed = composeMessage(body, settings.signature);

  return {
    ok: true,
    subject,
    body,
    text: composed.text,
    html: composed.html,
    greeting,
    greetingSource,
    companyName: company?.name ?? null,
    kind: input.source.kind,
    sequenceStep,
    campaignId,
    priority,
    threading,
    willSendForReal: !(input.respectDryRun && settings.dryRun),
  };
}

export interface TestMailSendResult {
  ok: true;
  preview: TestMailPreview;
  queueId: string;
  status: string;
  messageId: string | null;
  lastError: string | null;
  log: { id: string; dryRun: boolean; imapArchived: boolean } | null;
}

export async function sendTestMail(
  input: TestMailInput,
  deps: TestMailDeps = {},
): Promise<TestMailSendResult | BuildError> {
  // Jamais de brouillon à l'envoi : seul le template enregistré part.
  const built = await buildTestMail({ ...input, draftTemplate: undefined }, deps);
  if (!built.ok) return built;
  const { ok: _ok, ...preview } = built;

  const base = await getMailSettings();
  // Test « réel » : on lève dryRun pour CET envoi uniquement (copie locale
  // des réglages ; rien n'est écrit).
  const settings = preview.willSendForReal ? { ...base, dryRun: false } : base;

  const entry = await insertTestEntry({
    companyId: input.companyId ?? "test",
    kind: preview.kind,
    sequenceStep: preview.sequenceStep,
    campaignId: preview.campaignId,
    priority: preview.priority,
    subject: preview.subject,
    body: preview.body,
    snapshot: { name: preview.companyName ?? "Test", email: input.to, greeting: preview.greeting },
    threading: preview.threading,
  });

  const smtp =
    deps.smtp ?? (settings.dryRun ? createDryRunClient() : await createNodemailerClient(settings));
  const imap = await resolveTestImap(deps.imap, settings);
  try {
    if (imap) {
      await imap.ensureFolder(settings.imap.archiveFolder).catch((err: unknown) =>
        logger.warn("mailing.test.ensure_folder_failed", { error: err instanceof Error ? err.message : String(err) }),
      );
    }
    // twenty=null : un test ne patche JAMAIS Twenty (garde-fou doublé par
    // `entry.test` dans processEntry).
    await processEntry(entry, settings, smtp, null, imap, new Date());
  } finally {
    if (imap && deps.imap === undefined) await imap.close().catch(() => undefined);
  }

  const [after, log] = await Promise.all([getQueueEntry(entry._id), findLogByQueueId(entry._id)]);
  logger.info("mailing.test.sent", { queueId: entry._id, to: input.to, status: after?.status });
  return {
    ok: true,
    preview,
    queueId: entry._id,
    status: after?.status ?? "unknown",
    messageId: after?.messageId ?? null,
    lastError: after?.lastError ?? null,
    log: log ? { id: log._id, dryRun: log.dryRun, imapArchived: log.imapArchived } : null,
  };
}

async function resolveTestImap(
  supplied: ImapClient | null | undefined,
  settings: Awaited<ReturnType<typeof getMailSettings>>,
): Promise<ImapClient | null> {
  if (supplied !== undefined) return supplied;
  if (settings.dryRun || !settings.imap.host) return null;
  try {
    return await createImapflowClient(settings);
  } catch (err) {
    logger.warn("mailing.test.imap_connect_failed", { error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}
