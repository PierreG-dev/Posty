import { connectDb } from "@/modules/shared/db/mongoose";
import type {
  MailQueueEntry,
  MailQueueKind,
  MailQueuePriority,
  MailQueueSnapshot,
  MailQueueStatus,
  MailQueueThreading,
} from "@/modules/mailing/domain/mail-queue";
import { MailQueueModel, type MailQueueMongoDoc } from "./mail-queue-model";

function toDomain(doc: MailQueueMongoDoc): MailQueueEntry {
  return {
    _id: String(doc._id),
    companyId: doc.companyId,
    kind: doc.kind as MailQueueKind,
    sequenceStep: doc.sequenceStep ?? null,
    campaignId: doc.campaignId ?? null,
    priority: doc.priority as MailQueuePriority,
    subject: doc.subject,
    body: doc.body,
    snapshot: {
      name: doc.snapshot.name,
      email: doc.snapshot.email,
      greeting: doc.snapshot.greeting,
    },
    threading: doc.threading
      ? { inReplyTo: doc.threading.inReplyTo ?? null, references: doc.threading.references ?? null }
      : null,
    status: doc.status as MailQueueStatus,
    attempts: doc.attempts ?? 0,
    lastError: doc.lastError ?? null,
    messageId: doc.messageId ?? null,
    cancelReason: doc.cancelReason ?? null,
    test: doc.test ?? false,
    createdAt: doc.createdAt,
    sentAt: doc.sentAt ?? null,
    updatedAt: doc.updatedAt,
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: number; codeName?: string };
  return e.code === 11000 || e.codeName === "DuplicateKey";
}

export interface EnqueueInput {
  companyId: string;
  kind: MailQueueKind;
  sequenceStep: number | null;
  campaignId: string | null;
  priority: MailQueuePriority;
  subject: string;
  body: string;
  snapshot: MailQueueSnapshot;
  threading: MailQueueThreading | null;
}

export type EnqueueResult =
  | { duplicate: false; entry: MailQueueEntry }
  | { duplicate: true };

/**
 * Insère UNE entrée. Duplicate (violation d'un des index uniques) = abandon
 * silencieux. C'est le garde-fou §4.5 : deux appels concurrents n'insèrent
 * qu'une seule ligne.
 */
export async function enqueue(input: EnqueueInput): Promise<EnqueueResult> {
  await connectDb();
  try {
    const doc = await MailQueueModel.create({
      companyId: input.companyId,
      kind: input.kind,
      sequenceStep: input.sequenceStep,
      campaignId: input.campaignId,
      priority: input.priority,
      subject: input.subject,
      body: input.body,
      snapshot: input.snapshot,
      threading: input.threading,
      status: "pending",
      attempts: 0,
      active: true,
    });
    return { duplicate: false, entry: toDomain(doc.toObject() as MailQueueMongoDoc) };
  } catch (err) {
    if (isDuplicateKeyError(err)) return { duplicate: true };
    throw err;
  }
}

export interface ListQueueQuery {
  status?: MailQueueStatus | MailQueueStatus[];
  companyId?: string;
  kind?: MailQueueKind;
  sequenceStep?: number;
  /** true = uniquement les tests ; false = sans les tests ; absent = tout. */
  test?: boolean;
  /** Recherche (insensible à la casse) : nom, email, sujet. */
  q?: string;
  limit?: number;
  skip?: number;
  /** priority = ordre d'envoi ; recent = création décroissante ; updated = dernière modif. */
  sort?: "priority" | "recent" | "updated";
}

function queueFilter(query: ListQueueQuery): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (query.status) {
    filter.status = Array.isArray(query.status) ? { $in: query.status } : query.status;
  }
  if (query.companyId) filter.companyId = query.companyId;
  if (query.kind) filter.kind = query.kind;
  if (query.sequenceStep !== undefined) filter.sequenceStep = query.sequenceStep;
  if (query.test === true) filter.test = true;
  else if (query.test === false) filter.test = { $ne: true };
  const q = query.q?.trim();
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ "snapshot.name": re }, { "snapshot.email": re }, { subject: re }];
  }
  return filter;
}

const QUEUE_SORTS = {
  priority: { priority: 1, createdAt: 1 },
  recent: { createdAt: -1 },
  updated: { updatedAt: -1 },
} as const;

export async function listQueue(query: ListQueueQuery = {}): Promise<MailQueueEntry[]> {
  await connectDb();
  const docs = await MailQueueModel.find(queueFilter(query))
    .sort(QUEUE_SORTS[query.sort ?? "priority"])
    .skip(Math.max(query.skip ?? 0, 0))
    .limit(Math.min(query.limit ?? 200, 500))
    .lean<MailQueueMongoDoc[]>();
  return docs.map(toDomain);
}

export async function countQueue(query: ListQueueQuery = {}): Promise<number> {
  await connectDb();
  return MailQueueModel.countDocuments(queueFilter(query));
}

/** Nombre d'entrées par statut (onglets de la file). */
export async function countQueueGroupedByStatus(): Promise<Record<MailQueueStatus, number>> {
  await connectDb();
  const rows = await MailQueueModel.aggregate<{ _id: MailQueueStatus; count: number }>([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const out: Record<MailQueueStatus, number> = { pending: 0, sending: 0, sent: 0, failed: 0, cancelled: 0 };
  for (const r of rows) if (r._id in out) out[r._id] = r.count;
  return out;
}

/**
 * Bucket de claim pour séparer ce qui échappe au `dailyCap` (relances de
 * séquence, prioritaires et intouchables) de ce qui y est soumis (step 0 et
 * campagnes). `undefined` = pas de filtre (comportement historique).
 *
 * - `"relance"` : séquence step 1 ou 2 — sortent quoi qu'il arrive.
 * - `"capped"`  : séquence step 0 OU campagne — soumis au cap quotidien.
 */
export type ClaimBucket = "relance" | "capped";

/**
 * Passe atomiquement une entrée de `pending` à `sending`. Le sender l'utilise
 * comme claim : deux processus concurrents ne peuvent pas récupérer la même
 * entrée.
 */
export async function claimNextPending(bucket?: ClaimBucket): Promise<MailQueueEntry | null> {
  await connectDb();
  // Les tests ne sont jamais `pending` ; le filtre est une ceinture.
  const filter: Record<string, unknown> = { status: "pending", test: { $ne: true } };
  if (bucket === "relance") {
    filter.kind = "sequence";
    filter.sequenceStep = { $in: [1, 2] };
  } else if (bucket === "capped") {
    filter.$or = [{ kind: "campaign" }, { kind: "sequence", sequenceStep: 0 }];
  }
  const doc = await MailQueueModel.findOneAndUpdate(
    filter,
    { $set: { status: "sending" } },
    {
      new: true,
      sort: { priority: 1, createdAt: 1 },
    },
  ).lean<MailQueueMongoDoc>();
  return doc ? toDomain(doc) : null;
}

export async function markSent(
  id: string,
  info: { messageId: string; sentAt: Date },
): Promise<void> {
  await connectDb();
  await MailQueueModel.updateOne(
    { _id: id },
    { $set: { status: "sent", messageId: info.messageId, sentAt: info.sentAt } },
  );
}

export async function markFailed(id: string, error: string): Promise<void> {
  await connectDb();
  await MailQueueModel.updateOne(
    { _id: id },
    {
      $set: { status: "failed", lastError: error.slice(0, 1000) },
      $inc: { attempts: 1 },
    },
  );
}

/**
 * Annule une entrée. Restreint aux statuts non terminaux : annuler une entrée
 * `sent` la sortirait de l'index d'unicité et autoriserait un renvoi du step.
 * Renvoie `false` si l'entrée n'était pas dans un des statuts autorisés.
 */
export async function markCancelled(
  id: string,
  reason: string,
  fromStatuses: readonly MailQueueStatus[] = ["pending", "sending"],
): Promise<boolean> {
  await connectDb();
  const r = await MailQueueModel.updateOne(
    { _id: id, status: { $in: [...fromStatuses] } },
    { $set: { status: "cancelled", cancelReason: reason.slice(0, 200), active: false } },
  );
  return r.modifiedCount > 0;
}

/**
 * B3 — une entrée reste `sending` si le process meurt entre le claim et
 * markSent/markFailed. On la passe en `failed` (« interrupted ») et JAMAIS en
 * `pending` : on ne sait pas si le SMTP est parti, un renvoi automatique
 * risquerait un doublon. L'humain tranche via « Réessayer ».
 */
export async function failStaleSending(olderThan: Date): Promise<MailQueueEntry[]> {
  await connectDb();
  const stale = await MailQueueModel.find({ status: "sending", updatedAt: { $lt: olderThan } })
    .lean<MailQueueMongoDoc[]>();
  if (stale.length === 0) return [];
  await MailQueueModel.updateMany(
    { _id: { $in: stale.map((d) => d._id) }, status: "sending" },
    {
      $set: { status: "failed", lastError: "interrupted: worker arrêté pendant l'envoi — vérifier avant de réessayer" },
      $inc: { attempts: 1 },
    },
  );
  return stale.map(toDomain);
}

/**
 * Réouvre une entrée `failed` en `pending`. Utilisée par l'action « Réessayer »
 * de l'UI (les échecs SMTP ne sont pas re-tentés automatiquement, cf. plan §8).
 */
export async function retryFailed(id: string): Promise<boolean> {
  await connectDb();
  // Une entrée de test n'est jamais réclamée par la boucle : la remettre en
  // pending la laisserait bloquée. On renvoie un test depuis /mailing/test.
  const r = await MailQueueModel.updateOne(
    { _id: id, status: "failed", test: { $ne: true } },
    { $set: { status: "pending", lastError: null } },
  );
  return r.modifiedCount > 0;
}

/**
 * Annule toutes les entrées `pending` d'un contact — utilisé quand un bounce
 * hard ou une pause tombe alors que des entrées sont déjà en file. Ne touche
 * pas aux entrées `sending` (elles sont déjà réclamées par un sender).
 */
export async function cancelPendingForCompany(
  companyId: string,
  reason: string,
): Promise<number> {
  await connectDb();
  const r = await MailQueueModel.updateMany(
    { companyId, status: "pending" },
    { $set: { status: "cancelled", cancelReason: reason.slice(0, 200), active: false } },
  );
  return r.modifiedCount ?? 0;
}

export interface TestEntryInput {
  companyId: string;
  kind: MailQueueKind;
  sequenceStep: number | null;
  campaignId: string | null;
  priority: MailQueuePriority;
  subject: string;
  body: string;
  snapshot: MailQueueSnapshot;
  threading: MailQueueThreading | null;
}

/**
 * Entrée de test : créée directement en `sending` (jamais réclamable par la
 * boucle), `active=false` (hors index d'unicité), `test=true`.
 */
export async function insertTestEntry(input: TestEntryInput): Promise<MailQueueEntry> {
  await connectDb();
  const doc = await MailQueueModel.create({
    ...input,
    status: "sending",
    attempts: 0,
    active: false,
    test: true,
  });
  return toDomain(doc.toObject() as MailQueueMongoDoc);
}

export async function getQueueEntry(id: string): Promise<MailQueueEntry | null> {
  await connectDb();
  const doc = await MailQueueModel.findById(id).lean<MailQueueMongoDoc>();
  return doc ? toDomain(doc) : null;
}

/** Compte les entrées réelles (tests exclus) dans un statut. */
export async function countQueueByStatus(status: MailQueueStatus): Promise<number> {
  await connectDb();
  return MailQueueModel.countDocuments({ status, test: { $ne: true } });
}

export interface PendingBreakdown {
  total: number;
  byPriority: { p1: number; p2: number; p3: number };
}

export async function countPendingBreakdown(): Promise<PendingBreakdown> {
  await connectDb();
  const rows = await MailQueueModel.aggregate<{ _id: number; count: number }>([
    { $match: { status: "pending", test: { $ne: true } } },
    { $group: { _id: "$priority", count: { $sum: 1 } } },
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
