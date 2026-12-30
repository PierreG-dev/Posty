import mongoose from "mongoose";
import { connectDb } from "@/modules/shared/db/mongoose";
import { MailQueueModel } from "@/modules/mailing/repositories/mail-queue-model";
import { MailLogModel } from "@/modules/mailing/repositories/mail-log-model";

// One-shot (lot 12) :
//   1. mail_queue : backfill `active` (false pour cancelled, true sinon) ;
//   2. mail_queue : remplace les index uniques historiques (filtre partiel
//      sur `kind` seul) par ceux du modèle (filtre `kind` + `active: true`).
//      Sans ça, une entrée annulée bloque le step à vie ;
//   3. mail_log : `toEmail` en minuscules (matching bounces / réponses).
//
// Dry-run par défaut — affiche les comptes sans rien écrire.
// Usage : npx tsx --env-file=.env scripts/migrate-queue-active.ts [--apply]

const LEGACY_INDEXES = ["companyId_1_kind_1_sequenceStep_1", "companyId_1_campaignId_1"];

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  await connectDb();

  const toDeactivate = await MailQueueModel.countDocuments({ status: "cancelled", active: { $ne: false } });
  const toActivate = await MailQueueModel.countDocuments({ status: { $ne: "cancelled" }, active: { $exists: false } });
  const indexes = await MailQueueModel.collection.indexes();
  const legacy = indexes.filter((i) => i.name && LEGACY_INDEXES.includes(i.name)).map((i) => i.name);
  const mixedCase = await MailLogModel.countDocuments({ toEmail: { $regex: /[A-Z]/ } });

  console.log(apply ? "=== APPLY ===" : "=== DRY-RUN (ajouter --apply pour écrire) ===");
  console.log({ toDeactivate, toActivate, legacyIndexes: legacy, mailLogMixedCase: mixedCase });

  if (!apply) {
    await mongoose.disconnect();
    return;
  }

  const r1 = await MailQueueModel.updateMany(
    { status: "cancelled", active: { $ne: false } },
    { $set: { active: false } },
  );
  const r2 = await MailQueueModel.updateMany(
    { status: { $ne: "cancelled" }, active: { $exists: false } },
    { $set: { active: true } },
  );
  console.log(`mail_queue active=false : ${r1.modifiedCount} · active=true : ${r2.modifiedCount}`);

  for (const name of legacy) {
    if (!name) continue;
    await MailQueueModel.collection.dropIndex(name);
    console.log(`index supprimé : ${name}`);
  }
  await MailQueueModel.createIndexes();
  console.log("index du modèle créés :", (await MailQueueModel.collection.indexes()).map((i) => i.name));

  // Lowercase par pipeline d'update (MongoDB >= 4.2).
  const r3 = await MailLogModel.updateMany({ toEmail: { $regex: /[A-Z]/ } }, [
    { $set: { toEmail: { $toLower: "$toEmail" } } },
  ]);
  console.log(`mail_log toEmail normalisés : ${r3.modifiedCount}`);

  await mongoose.disconnect();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
