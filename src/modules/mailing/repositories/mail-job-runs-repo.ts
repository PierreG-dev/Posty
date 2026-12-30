import { Schema, model, models, type Model } from "mongoose";
import { connectDb } from "@/modules/shared/db/mongoose";
import { MAIL_JOBS, type JobRunState, type MailJob } from "@/modules/mailing/domain/job-runs";

// B12 — un document par job planifié (`_id` = nom du job).

interface MailJobRunDoc {
  _id: string;
  lastRunAt: Date | null;
  lastOk: boolean | null;
  lastSummary: string | null;
  lastMissedAlertFor: Date | null;
}

const mailJobRunSchema = new Schema<MailJobRunDoc>(
  {
    _id: { type: String, enum: MAIL_JOBS },
    lastRunAt: { type: Date, default: null },
    lastOk: { type: Boolean, default: null },
    lastSummary: { type: String, default: null },
    lastMissedAlertFor: { type: Date, default: null },
  },
  { collection: "mail_job_runs", timestamps: false },
);

type MailJobRunModelT = Model<MailJobRunDoc>;
const MailJobRunModel: MailJobRunModelT =
  (models.MailJobRun as MailJobRunModelT | undefined) ?? model<MailJobRunDoc>("MailJobRun", mailJobRunSchema);

export async function recordJobRun(
  job: MailJob,
  at: Date,
  result: { ok: boolean; summary: string },
): Promise<void> {
  await connectDb();
  await MailJobRunModel.updateOne(
    { _id: job },
    { $set: { lastRunAt: at, lastOk: result.ok, lastSummary: result.summary.slice(0, 300) } },
    { upsert: true },
  );
}

export async function listJobRuns(): Promise<Map<MailJob, JobRunState>> {
  await connectDb();
  const docs = await MailJobRunModel.find({}).lean<MailJobRunDoc[]>();
  const out = new Map<MailJob, JobRunState>();
  for (const d of docs) {
    const job = d._id as MailJob;
    if (!MAIL_JOBS.includes(job)) continue;
    out.set(job, {
      job,
      lastRunAt: d.lastRunAt ?? null,
      lastOk: d.lastOk ?? null,
      lastSummary: d.lastSummary ?? null,
      lastMissedAlertFor: d.lastMissedAlertFor ?? null,
    });
  }
  return out;
}

/**
 * Marque l'occurrence comme notifiée. Renvoie `false` si elle l'était déjà
 * (deux checks concurrents → une seule notif).
 */
export async function claimMissedAlert(job: MailJob, occurrence: Date): Promise<boolean> {
  await connectDb();
  const r = await MailJobRunModel.updateOne(
    { _id: job, $or: [{ lastMissedAlertFor: null }, { lastMissedAlertFor: { $lt: occurrence } }] },
    { $set: { lastMissedAlertFor: occurrence } },
  );
  if (r.matchedCount > 0) return true;
  // Pas de document pour ce job (jamais tourné) : on le crée.
  try {
    await MailJobRunModel.create({ _id: job, lastMissedAlertFor: occurrence });
    return true;
  } catch {
    return false; // doc existant avec une alerte >= occurrence
  }
}
