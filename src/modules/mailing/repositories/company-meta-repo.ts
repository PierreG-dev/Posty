import { connectDb } from "@/modules/shared/db/mongoose";
import type { Bounce, CompanyMeta, LastReply } from "@/modules/mailing/domain/company-meta";
import { CompanyMetaModel, type CompanyMetaDoc } from "./company-meta-model";

type WithTs = CompanyMetaDoc & { updatedAt: Date };

function toDomain(doc: WithTs): CompanyMeta {
  return {
    _id: String(doc._id),
    companyId: doc.companyId,
    greeting: doc.greeting ?? null,
    greetingEditedByHuman: doc.greetingEditedByHuman,
    paused: doc.paused,
    pausedReason: doc.pausedReason ?? null,
    pausedAt: doc.pausedAt ?? null,
    bounce: doc.bounce
      ? {
          kind: doc.bounce.kind,
          count: doc.bounce.count,
          lastAt: doc.bounce.lastAt,
          lastCode: doc.bounce.lastCode,
        }
      : null,
    lastReply: doc.lastReply
      ? {
          from: doc.lastReply.from ?? "",
          subject: doc.lastReply.subject ?? "",
          snippet: doc.lastReply.snippet ?? "",
          at: doc.lastReply.at,
        }
      : null,
    promotedAt: doc.promotedAt ?? null,
    updatedAt: doc.updatedAt,
  };
}

export async function getMeta(companyId: string): Promise<CompanyMeta | null> {
  await connectDb();
  const doc = await CompanyMetaModel.findOne({ companyId }).lean<WithTs>();
  return doc ? toDomain(doc) : null;
}

export async function listMetaByIds(companyIds: readonly string[]): Promise<Map<string, CompanyMeta>> {
  await connectDb();
  if (companyIds.length === 0) return new Map();
  const docs = await CompanyMetaModel.find({ companyId: { $in: [...companyIds] } }).lean<WithTs[]>();
  return new Map(docs.map((d) => [d.companyId, toDomain(d)]));
}

/**
 * Écrit la salutation générée par le service. Ne l'écrase JAMAIS si l'humain
 * l'a éditée à la main (§6.1 — la salutation est éditable, et la main humaine
 * gagne sur l'IA).
 */
export async function setGeneratedGreeting(
  companyId: string,
  greeting: string,
  opts: { force?: boolean } = {},
): Promise<CompanyMeta> {
  await connectDb();
  // `force` : régénération demandée explicitement par l'humain (bouton) —
  // elle écrase une édition manuelle et lève le drapeau.
  const doc = await CompanyMetaModel.findOneAndUpdate(
    opts.force ? { companyId } : { companyId, greetingEditedByHuman: { $ne: true } },
    { $set: opts.force ? { greeting, greetingEditedByHuman: false } : { greeting } },
    { new: true, upsert: false },
  ).lean<WithTs>();
  if (doc) return toDomain(doc);
  // Soit le doc existe avec greetingEditedByHuman=true, soit il n'existe pas
  // du tout. On tente un insert; si conflit sur companyId, on relit.
  try {
    const created = await CompanyMetaModel.create({ companyId, greeting });
    return toDomain(created.toObject() as WithTs);
  } catch {
    const existing = await CompanyMetaModel.findOne({ companyId }).lean<WithTs>();
    if (!existing) throw new Error(`Meta introuvable pour ${companyId}`);
    return toDomain(existing);
  }
}

/**
 * Écriture d'une salutation par l'humain — pose le flag `greetingEditedByHuman`.
 */
export async function setManualGreeting(companyId: string, greeting: string): Promise<CompanyMeta> {
  await connectDb();
  const doc = await CompanyMetaModel.findOneAndUpdate(
    { companyId },
    { $set: { greeting, greetingEditedByHuman: true } },
    { new: true, upsert: true },
  ).lean<WithTs>();
  if (!doc) throw new Error(`Meta introuvable après upsert : ${companyId}`);
  return toDomain(doc);
}

export async function setPaused(
  companyId: string,
  paused: boolean,
  reason: "reply" | "manual" | null,
): Promise<CompanyMeta> {
  await connectDb();
  const patch = paused
    ? { paused: true, pausedReason: reason, pausedAt: new Date() }
    : { paused: false, pausedReason: null, pausedAt: null };
  const doc = await CompanyMetaModel.findOneAndUpdate(
    { companyId },
    { $set: patch },
    { new: true, upsert: true },
  ).lean<WithTs>();
  if (!doc) throw new Error(`Meta introuvable après upsert : ${companyId}`);
  return toDomain(doc);
}

/**
 * Métas correspondant à un état donné (§11 dashboard : bandeaux « réponses à
 * traiter · bounces récents »).
 */
export interface MetaFilter {
  paused?: boolean;
  pausedReason?: "reply" | "manual";
  bounceKind?: "hard" | "soft";
}

function metaQuery(filter: MetaFilter): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  if (typeof filter.paused === "boolean") q.paused = filter.paused;
  if (filter.pausedReason) q.pausedReason = filter.pausedReason;
  if (filter.bounceKind) q["bounce.kind"] = filter.bounceKind;
  return q;
}

export async function listMeta(filter: MetaFilter): Promise<CompanyMeta[]> {
  await connectDb();
  // Bounces triés par date de bounce, pauses par date de pause.
  const sort: Record<string, 1 | -1> = filter.bounceKind ? { "bounce.lastAt": -1 } : { pausedAt: -1 };
  const docs = await CompanyMetaModel.find(metaQuery(filter)).sort(sort).limit(200).lean<WithTs[]>();
  return docs.map(toDomain);
}

export async function countMeta(filter: MetaFilter): Promise<number> {
  await connectDb();
  return CompanyMetaModel.countDocuments(metaQuery(filter));
}

export async function setLastReply(companyId: string, reply: LastReply): Promise<void> {
  await connectDb();
  await CompanyMetaModel.updateOne({ companyId }, { $set: { lastReply: reply } }, { upsert: true });
}

export async function markPromoted(companyId: string, at: Date): Promise<void> {
  await connectDb();
  await CompanyMetaModel.updateOne({ companyId }, { $set: { promotedAt: at } }, { upsert: true });
}

export interface MetaStats {
  replied: number;
  promoted: number;
  repliedSince: number;
  hardBouncesSince: number;
}

/** Compteurs de l'entonnoir (page Aujourd'hui). `since` = début de semaine. */
export async function metaStats(since: Date): Promise<MetaStats> {
  await connectDb();
  const [replied, promoted, repliedSince, hardBouncesSince] = await Promise.all([
    CompanyMetaModel.countDocuments({ lastReply: { $ne: null } }),
    CompanyMetaModel.countDocuments({ promotedAt: { $ne: null } }),
    CompanyMetaModel.countDocuments({ "lastReply.at": { $gte: since } }),
    CompanyMetaModel.countDocuments({ "bounce.kind": "hard", "bounce.lastAt": { $gte: since } }),
  ]);
  return { replied, promoted, repliedSince, hardBouncesSince };
}

export async function setBounce(companyId: string, bounce: Bounce | null): Promise<CompanyMeta> {
  await connectDb();
  const doc = await CompanyMetaModel.findOneAndUpdate(
    { companyId },
    { $set: { bounce } },
    { new: true, upsert: true },
  ).lean<WithTs>();
  if (!doc) throw new Error(`Meta introuvable après upsert : ${companyId}`);
  return toDomain(doc);
}
