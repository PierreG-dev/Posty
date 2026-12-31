import { Schema, model, models, type Model } from "mongoose";
import { connectDb } from "@/modules/shared/db/mongoose";
import { CONNECTION_KINDS, type ConnectionCheck, type ConnectionKind } from "@/modules/mailing/domain/setup";

// Résultat du dernier « Tester la connexion » (SMTP, IMAP, Twenty), un
// document par type : affiché dans les réglages (« testé le … ») et dans la
// checklist de démarrage.

interface CheckDoc {
  _id: ConnectionKind;
  ok: boolean;
  at: Date;
  detail: string;
}

const checkSchema = new Schema<CheckDoc>(
  {
    _id: { type: String, enum: CONNECTION_KINDS },
    ok: { type: Boolean, required: true },
    at: { type: Date, required: true },
    detail: { type: String, default: "" },
  },
  { collection: "mail_connection_checks", timestamps: false },
);

type CheckModelT = Model<CheckDoc>;
const CheckModel: CheckModelT = (models.MailConnectionCheck as CheckModelT | undefined) ?? model<CheckDoc>("MailConnectionCheck", checkSchema);

export async function recordConnectionCheck(kind: ConnectionKind, ok: boolean, detail: string, at = new Date()): Promise<void> {
  await connectDb();
  await CheckModel.updateOne({ _id: kind }, { $set: { ok, at, detail: detail.slice(0, 500) } }, { upsert: true });
}

export async function listConnectionChecks(): Promise<Partial<Record<ConnectionKind, ConnectionCheck>>> {
  await connectDb();
  const docs = await CheckModel.find({}).lean<CheckDoc[]>();
  return Object.fromEntries(docs.map((d) => [d._id, { ok: d.ok, at: d.at, detail: d.detail }]));
}
