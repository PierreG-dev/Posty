import { connectDb } from "@/modules/shared/db/mongoose";
import { env } from "@/modules/shared/env";
import { SettingsModel, SETTINGS_ID, type SettingsDoc } from "./model";

export async function getSettings(): Promise<SettingsDoc> {
  await connectDb();
  const existing = await SettingsModel.findById(SETTINGS_ID).lean<SettingsDoc>();
  if (existing) return existing;
  const created = await SettingsModel.create({ _id: SETTINGS_ID });
  return created.toObject() as SettingsDoc;
}

export interface PushoverCredentials {
  userKey: string;
  appToken: string;
}

/**
 * Identifiants Pushover effectifs : base d'abord, repli .env
 * (PUSHOVER_USER_KEY / PUSHOVER_APP_TOKEN). `null` si désactivé ou incomplet.
 */
export async function getPushoverCredentials(): Promise<PushoverCredentials | null> {
  const s = await getSettings();
  if (!s.pushover?.enabled) return null;
  const e = env();
  const userKey = s.pushover.userKey || e.PUSHOVER_USER_KEY;
  const appToken = s.pushover.appToken || e.PUSHOVER_APP_TOKEN;
  return userKey && appToken ? { userKey, appToken } : null;
}

export type PushoverSecretSource = "db" | "env" | "none";

/** Vue UI : jamais les clés elles-mêmes, seulement leur provenance. */
export interface PushoverStatus {
  enabled: boolean;
  userKey: PushoverSecretSource;
  appToken: PushoverSecretSource;
}

export async function getPushoverStatus(): Promise<PushoverStatus> {
  const s = await getSettings();
  const e = env();
  const src = (db: string | null | undefined, fromEnv: string | undefined): PushoverSecretSource =>
    db ? "db" : fromEnv ? "env" : "none";
  return {
    enabled: Boolean(s.pushover?.enabled),
    userKey: src(s.pushover?.userKey, e.PUSHOVER_USER_KEY),
    appToken: src(s.pushover?.appToken, e.PUSHOVER_APP_TOKEN),
  };
}

/** Clé vide ou absente = inchangée. */
export async function updatePushover(patch: {
  enabled: boolean;
  userKey?: string | null;
  appToken?: string | null;
}): Promise<PushoverStatus> {
  await connectDb();
  const set: Record<string, unknown> = { "pushover.enabled": patch.enabled };
  if (patch.userKey) set["pushover.userKey"] = patch.userKey.trim();
  if (patch.appToken) set["pushover.appToken"] = patch.appToken.trim();
  await SettingsModel.updateOne({ _id: SETTINGS_ID }, { $set: set }, { upsert: true });
  return getPushoverStatus();
}
