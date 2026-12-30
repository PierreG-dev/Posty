import { logger } from "@/modules/shared/logger";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { composeMessage, type SignatureCfg } from "@/modules/mailing/domain/signature";
import { createNodemailerClient, type SmtpClient } from "./smtp";

// Envoi d'un VRAI mail de test avec la signature (même non enregistrée) :
// la seule façon de vérifier le rendu chez un client réel (Gmail, Outlook…).
// Envoyé même en dryRun — c'est un geste explicite de l'utilisateur — mais
// jamais journalisé dans mail_log (n'entre pas dans le quota ni le suivi).

export const TEST_BODY = `Bonjour,

Ceci est un mail de test envoyé depuis Posty pour vérifier le rendu de la signature.
Le corps des mails de prospection reste en texte ; la signature est ajoutée à l'envoi.

Lien de contrôle : https://example.com`;

export type SignatureTestResult =
  | { ok: true; messageId: string; to: string; html: boolean }
  | { ok: false; error: string };

export async function sendSignatureTest(
  input: { to: string; signature: SignatureCfg },
  deps: { smtp?: SmtpClient } = {},
): Promise<SignatureTestResult> {
  const settings = await getMailSettings();
  if (!deps.smtp && !settings.smtp.host) {
    return { ok: false, error: "SMTP non configuré (host vide en base et dans .env)" };
  }
  const from = settings.smtp.from || settings.smtp.user;
  if (!from) return { ok: false, error: "Expéditeur (From) non configuré" };

  const message = composeMessage(TEST_BODY, { ...input.signature, enabled: true });
  try {
    const smtp = deps.smtp ?? (await createNodemailerClient(settings));
    const res = await smtp.send({
      from,
      to: input.to,
      subject: "Posty — test de signature",
      text: message.text,
      html: message.html,
    });
    logger.info("mailing.signature.test_sent", { to: input.to, html: message.html !== null });
    return { ok: true, messageId: res.messageId, to: input.to, html: message.html !== null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn("mailing.signature.test_failed", { to: input.to, error: msg });
    return { ok: false, error: msg };
  }
}
