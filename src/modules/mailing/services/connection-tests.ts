import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { verifySmtp } from "./smtp";
import { probeImap } from "./imap";

// Boutons « Tester » des réglages. Testent la configuration ENREGISTRÉE
// (Mongo + repli .env), pas les champs en cours d'édition.

export type ConnectionTestResult = { ok: true; detail: string } | { ok: false; error: string };

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function testSmtpConnection(): Promise<ConnectionTestResult> {
  const s = await getMailSettings();
  try {
    await verifySmtp(s);
    return { ok: true, detail: `Connexion et authentification OK sur ${s.smtp.host}:${s.smtp.port}.` };
  } catch (err) {
    return { ok: false, error: errMsg(err) };
  }
}

export async function testImapConnection(): Promise<ConnectionTestResult> {
  const s = await getMailSettings();
  try {
    const r = await probeImap(s);
    const base = `Connexion OK sur ${s.imap.host}:${s.imap.port} — ${r.folders.length} dossiers.`;
    if (r.missing.length === 0) return { ok: true, detail: base };
    // Le dossier d'archive est créé automatiquement au 1er envoi ; INBOX/spam
    // mal nommés, eux, ne seront jamais inspectés.
    return {
      ok: true,
      detail: `${base} Introuvable(s) : ${r.missing.join(", ")}. Dossiers disponibles : ${r.folders.slice(0, 15).join(", ")}${r.folders.length > 15 ? "…" : ""}`,
    };
  } catch (err) {
    return { ok: false, error: errMsg(err) };
  }
}
