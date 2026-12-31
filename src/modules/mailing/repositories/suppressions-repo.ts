import { Schema, model, models, type Model } from "mongoose";
import { connectDb } from "@/modules/shared/db/mongoose";
import {
  SUPPRESSION_KINDS,
  suppressionKeysFor,
  type Suppression,
  type SuppressionKind,
} from "@/modules/mailing/domain/suppression";

// Liste « Ne plus contacter » (collection mail_suppressions). `value` est
// unique : ajouter deux fois la même adresse ne crée pas de doublon.

interface SuppressionDoc {
  _id: string;
  kind: SuppressionKind;
  value: string;
  reason: string;
  companyId: string | null;
  createdAt: Date;
}

const suppressionSchema = new Schema<SuppressionDoc>(
  {
    kind: { type: String, enum: SUPPRESSION_KINDS, required: true },
    value: { type: String, required: true, unique: true, lowercase: true, trim: true },
    reason: { type: String, default: "" },
    companyId: { type: String, default: null },
  },
  { collection: "mail_suppressions", timestamps: { createdAt: true, updatedAt: false } },
);

type SuppressionModelT = Model<SuppressionDoc>;
const SuppressionModel: SuppressionModelT =
  (models.MailSuppression as SuppressionModelT | undefined) ??
  model<SuppressionDoc>("MailSuppression", suppressionSchema);

function toDomain(d: SuppressionDoc): Suppression {
  return {
    _id: String(d._id),
    kind: d.kind,
    value: d.value,
    reason: d.reason ?? "",
    companyId: d.companyId ?? null,
    createdAt: d.createdAt,
  };
}

export async function listSuppressions(): Promise<Suppression[]> {
  await connectDb();
  const docs = await SuppressionModel.find({}).sort({ createdAt: -1 }).limit(5000).lean<SuppressionDoc[]>();
  return docs.map(toDomain);
}

/**
 * Entrée qui bloque cette adresse (adresse exacte, son domaine) ou cette
 * école (companyId, même si son adresse a changé dans Twenty), ou null.
 */
export async function findSuppressionFor(email: string, companyId?: string | null): Promise<Suppression | null> {
  await connectDb();
  const or: Record<string, unknown>[] = [{ value: { $in: suppressionKeysFor(email) } }];
  if (companyId) or.push({ companyId });
  const doc = await SuppressionModel.findOne({ $or: or }).lean<SuppressionDoc>();
  return doc ? toDomain(doc) : null;
}

/** Ajoute (ou met à jour le motif d'une entrée existante). */
export async function addSuppression(input: {
  kind: SuppressionKind;
  value: string;
  reason: string;
  companyId: string | null;
}): Promise<Suppression> {
  await connectDb();
  const doc = await SuppressionModel.findOneAndUpdate(
    { value: input.value },
    { $set: { reason: input.reason, ...(input.companyId ? { companyId: input.companyId } : {}) }, $setOnInsert: { kind: input.kind } },
    { new: true, upsert: true },
  ).lean<SuppressionDoc>();
  if (!doc) throw new Error(`Suppression introuvable après upsert : ${input.value}`);
  return toDomain(doc);
}

export async function removeSuppression(id: string): Promise<boolean> {
  await connectDb();
  const r = await SuppressionModel.deleteOne({ _id: id });
  return r.deletedCount === 1;
}
