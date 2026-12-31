import { connectDb } from "@/modules/shared/db/mongoose";
import { DateTime } from "luxon";
import { PARIS } from "@/modules/shared/luxon";
import type { MailLogEntry } from "@/modules/mailing/domain/mail-log";
import { MailLogModel, type MailLogMongoDoc } from "./mail-log-model";

function toDomain(doc: MailLogMongoDoc): MailLogEntry {
  return {
    _id: String(doc._id),
    queueId: doc.queueId,
    companyId: doc.companyId,
    kind: doc.kind as "sequence" | "campaign",
    sequenceStep: doc.sequenceStep ?? null,
    campaignId: doc.campaignId ?? null,
    toEmail: doc.toEmail,
    subject: doc.subject,
    messageId: doc.messageId,
    sentAt: doc.sentAt,
    dryRun: doc.dryRun,
    imapArchived: doc.imapArchived ?? false,
    test: doc.test ?? false,
  };
}

export interface LogSentInput {
  queueId: string;
  companyId: string;
  kind: "sequence" | "campaign";
  sequenceStep: number | null;
  campaignId: string | null;
  toEmail: string;
  subject: string;
  messageId: string;
  sentAt: Date;
  dryRun: boolean;
  test?: boolean;
}

export async function logSent(input: LogSentInput): Promise<MailLogEntry> {
  await connectDb();
  const doc = await MailLogModel.create({ ...input, toEmail: input.toEmail.trim().toLowerCase() });
  return toDomain(doc.toObject() as MailLogMongoDoc);
}

export interface ListLogsQuery {
  companyId?: string;
  kind?: "sequence" | "campaign";
  step?: number;
  campaignId?: string;
  /** Recherche (insensible à la casse) dans l'email et le sujet. */
  q?: string;
  includeTests?: boolean;
  includeDryRun?: boolean;
  /** Uniquement les envois non archivés côté IMAP. */
  notArchivedOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export interface ListLogsResult {
  items: MailLogEntry[];
  total: number;
  page: number;
  pageSize: number;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Journal paginé, du plus récent au plus ancien (page Journal). */
export async function listLogs(query: ListLogsQuery = {}): Promise<ListLogsResult> {
  await connectDb();
  const filter: Record<string, unknown> = {};
  if (query.companyId) filter.companyId = query.companyId;
  if (query.kind) filter.kind = query.kind;
  if (typeof query.step === "number") filter.sequenceStep = query.step;
  if (query.campaignId) filter.campaignId = query.campaignId;
  if (!query.includeTests) filter.test = { $ne: true };
  if (!query.includeDryRun) filter.dryRun = false;
  if (query.notArchivedOnly) filter.imapArchived = { $ne: true };
  const q = query.q?.trim();
  if (q) {
    const re = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ toEmail: re }, { subject: re }];
  }
  const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), 200);
  const page = Math.max(query.page ?? 1, 1);
  const [docs, total] = await Promise.all([
    MailLogModel.find(filter)
      .sort({ sentAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean<MailLogMongoDoc[]>(),
    MailLogModel.countDocuments(filter),
  ]);
  return { items: docs.map(toDomain), total, page, pageSize };
}

export async function findLogByQueueId(queueId: string): Promise<MailLogEntry | null> {
  await connectDb();
  const doc = await MailLogModel.findOne({ queueId }).lean<MailLogMongoDoc>();
  return doc ? toDomain(doc) : null;
}

/**
 * Marque un envoi comme archivé (ou non) côté IMAP. §7.2 : un échec
 * d'archivage n'annule PAS l'envoi ; on flag `imapArchived=false` et on
 * notifie, mais le mail_log reste. Cette méthode est appelée par la boucle
 * d'envoi APRÈS la tentative d'APPEND, jamais avant.
 */
export async function markLogImapArchived(logId: string, archived: boolean): Promise<void> {
  await connectDb();
  await MailLogModel.updateOne({ _id: logId }, { $set: { imapArchived: archived } });
}

/**
 * Recherche le dernier envoi Posty à destination d'un email — utilisé par le
 * scan bounces pour retrouver le contact concerné à partir de l'adresse
 * extraite du DSN. On ignore les dryRun (ils n'ont pas d'existence côté SMTP).
 */
export async function findLastLogByEmail(email: string): Promise<MailLogEntry | null> {
  await connectDb();
  const doc = await MailLogModel.findOne({ toEmail: email.trim().toLowerCase(), dryRun: false, test: { $ne: true } })
    .sort({ sentAt: -1 })
    .lean<MailLogMongoDoc>();
  return doc ? toDomain(doc) : null;
}

/**
 * Recherche un envoi Posty par messageId — utilisé par le scan des réponses
 * pour attribuer un message entrant à un contact via In-Reply-To/References.
 */
export async function findLogByMessageId(messageId: string): Promise<MailLogEntry | null> {
  await connectDb();
  const doc = await MailLogModel.findOne({ messageId, test: { $ne: true } })
    .lean<MailLogMongoDoc>();
  return doc ? toDomain(doc) : null;
}

/**
 * Nodemailer renvoie le Message-ID AVEC chevrons (`<id@host>`) — c'est ce
 * que stocke mail_log — alors que le parseur IMAP les retire. On cherche donc
 * les deux formes.
 */
export function messageIdVariants(messageIds: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of messageIds) {
    const bare = raw.trim().replace(/^<|>$/g, "");
    if (!bare) continue;
    out.add(bare);
    out.add(`<${bare}>`);
  }
  return [...out];
}

export async function findAnyLogByMessageIds(messageIds: readonly string[]): Promise<MailLogEntry | null> {
  await connectDb();
  const variants = messageIdVariants(messageIds);
  if (variants.length === 0) return null;
  const doc = await MailLogModel.findOne({ messageId: { $in: variants }, test: { $ne: true } })
    .lean<MailLogMongoDoc>();
  return doc ? toDomain(doc) : null;
}

export interface SentStepRef {
  messageId: string;
  sentAt: Date;
}

/**
 * Envois de séquence RÉELS (dryRun exclus) pour un lot de contacts, indexés
 * par `${companyId}:${step}`. Sert à la réconciliation B5 : un step présent
 * ici mais pas encore reflété dans Twenty = PATCH perdu.
 */
export async function findSentSequenceLogs(
  companyIds: readonly string[],
): Promise<Map<string, SentStepRef>> {
  await connectDb();
  const out = new Map<string, SentStepRef>();
  if (companyIds.length === 0) return out;
  const docs = await MailLogModel.find(
    { companyId: { $in: [...companyIds] }, kind: "sequence", dryRun: false, test: { $ne: true } },
    { companyId: 1, sequenceStep: 1, messageId: 1, sentAt: 1 },
  )
    .sort({ sentAt: 1 })
    .lean<MailLogMongoDoc[]>();
  for (const d of docs) {
    if (d.sequenceStep == null) continue;
    out.set(`${d.companyId}:${d.sequenceStep}`, { messageId: d.messageId, sentAt: d.sentAt });
  }
  return out;
}

/**
 * Compte les envois réellement partis (dryRun exclus) sur la journée Paris
 * qui contient `at`. C'est la source du quota §6.2 : elle doit rester
 * cohérente même sur double exécution du job.
 */
export async function countSentOnParisDay(at: Date): Promise<number> {
  await connectDb();
  const start = DateTime.fromJSDate(at).setZone(PARIS).startOf("day");
  const end = start.plus({ days: 1 });
  return MailLogModel.countDocuments({
    dryRun: false,
    test: { $ne: true },
    sentAt: { $gte: start.toJSDate(), $lt: end.toJSDate() },
  });
}

export interface DailyBreakdown {
  total: number;
  byPriority: { p1: number; p2: number; p3: number };
}

/** Ventilation du quota consommé aujourd'hui, pour l'affichage dashboard. */
export async function countBreakdownOnParisDay(at: Date): Promise<DailyBreakdown> {
  await connectDb();
  const start = DateTime.fromJSDate(at).setZone(PARIS).startOf("day");
  const end = start.plus({ days: 1 });
  const rows = await MailLogModel.aggregate<{ _id: number | null; count: number }>([
    { $match: { dryRun: false, test: { $ne: true }, sentAt: { $gte: start.toJSDate(), $lt: end.toJSDate() } } },
    {
      $group: {
        _id: {
          $cond: [
            { $eq: ["$kind", "campaign"] },
            3,
            { $cond: [{ $eq: ["$sequenceStep", 0] }, 2, 1] },
          ],
        },
        count: { $sum: 1 },
      },
    },
  ]);
  const byPriority = { p1: 0, p2: 0, p3: 0 };
  let total = 0;
  for (const r of rows) {
    total += r.count;
    if (r._id === 1) byPriority.p1 = r.count;
    else if (r._id === 2) byPriority.p2 = r.count;
    else if (r._id === 3) byPriority.p3 = r.count;
  }
  return { total, byPriority };
}

/** Envois réels par jour Paris, de `from` (inclus) sur `days` jours. */
export async function countSentPerParisDay(from: Date, days: number): Promise<Array<{ day: string; count: number }>> {
  await connectDb();
  const start = DateTime.fromJSDate(from).setZone(PARIS).startOf("day");
  const end = start.plus({ days });
  const rows = await MailLogModel.aggregate<{ _id: string; count: number }>([
    { $match: { dryRun: false, test: { $ne: true }, sentAt: { $gte: start.toJSDate(), $lt: end.toJSDate() } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$sentAt", timezone: PARIS } }, count: { $sum: 1 } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.count]));
  return Array.from({ length: days }, (_, i) => {
    const day = start.plus({ days: i }).toISODate() ?? "";
    return { day, count: byDay.get(day) ?? 0 };
  });
}

/** Nombre d'écoles ayant reçu au moins un vrai mail (hors tests et simulation). */
export async function countCompaniesContacted(): Promise<number> {
  await connectDb();
  const ids = await MailLogModel.distinct("companyId", { dryRun: false, test: { $ne: true } });
  return ids.length;
}

/** Un mail de test est-il réellement parti (checklist de démarrage) ? */
export async function hasRealTestMail(): Promise<boolean> {
  await connectDb();
  return (await MailLogModel.exists({ test: true, dryRun: false })) !== null;
}
