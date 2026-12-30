import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Settings singleton transverses. Depuis le retrait de LinkedIn, il ne porte
// plus que la configuration Pushover ; les réglages métier du mailing vivent
// dans `mail_settings`. Les anciens champs (linkedin.*, ai, autoGeneration…)
// peuvent subsister en base : ils sont ignorés (strict mode Mongoose).

const SINGLETON_ID = "singleton" as const;

const pushoverSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    userKey: { type: String, default: null },
    appToken: { type: String, default: null },
  },
  { _id: false },
);

const settingsSchema = new Schema(
  {
    _id: { type: String, default: SINGLETON_ID },
    pushover: { type: pushoverSchema, default: () => ({}) },
  },
  { timestamps: true, collection: "settings" },
);

export type SettingsDoc = InferSchemaType<typeof settingsSchema> & { _id: string };

type SettingsModelT = Model<SettingsDoc>;
export const SettingsModel: SettingsModelT =
  (models.Settings as SettingsModelT | undefined) ?? model<SettingsDoc>("Settings", settingsSchema);
export const SETTINGS_ID = SINGLETON_ID;
