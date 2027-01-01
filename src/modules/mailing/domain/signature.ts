import { z } from "zod";

// Signature d'email HTML. Le corps des mails reste rédigé en texte brut ; la
// signature est ajoutée À L'ENVOI (pas à l'enfilement) pour qu'une
// modification s'applique aussi aux mails déjà en file.
//
// Signature active ⇒ le mail part en multipart/alternative :
//   - text/plain : corps + "-- " + version texte de la signature ;
//   - text/html  : corps échappé (sauts de ligne → <br>) + signature HTML.
// Signature inactive ou vide ⇒ texte brut seul, exactement comme avant.

export const signatureCfgSchema = z.object({
  enabled: z.boolean().default(false),
  // Plafond large : les images intégrées (data:) sont un choix assumé. Le
  // poids et la compatibilité sont signalés par lintSignature, sans bloquer.
  html: z.string().max(500_000, "Signature trop lourde (500 000 caractères max)").default(""),
  // Version texte optionnelle. Vide = dérivée automatiquement du HTML.
  text: z.string().max(5_000).default(""),
});
export type SignatureCfg = z.infer<typeof signatureCfgSchema>;

export interface ComposedMessage {
  text: string;
  html: string | null;
}

/** Délimiteur de signature standard (RFC 3676 §4.3) : tiret, tiret, espace. */
const TEXT_SIG_DELIMITER = "-- ";

export function isSignatureActive(sig: SignatureCfg | null | undefined): sig is SignatureCfg {
  return !!sig && sig.enabled && sig.html.trim().length > 0;
}

export function composeMessage(body: string, sig: SignatureCfg | null | undefined): ComposedMessage {
  if (!isSignatureActive(sig)) return { text: body, html: null };
  const sigText = sig.text.trim() || htmlToText(sig.html);
  const text = sigText ? `${body.trimEnd()}\n\n${TEXT_SIG_DELIMITER}\n${sigText}\n` : body;
  const html = wrapHtmlDocument(
    `<div>${textToHtml(body.trimEnd())}</div>\n<br>\n<div class="posty-signature">${sanitizeSignatureHtml(sig.html)}</div>`,
  );
  return { text, html };
}

function wrapHtmlDocument(inner: string): string {
  // Pas de <style> : Gmail et Outlook en ignorent une partie. Styles inline
  // minimaux, aucune couleur imposée (le client garde son thème).
  return [
    "<!DOCTYPE html>",
    '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>',
    '<body style="margin:0;padding:0;">',
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;">',
    inner,
    "</div>",
    "</body></html>",
  ].join("\n");
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Corps texte → HTML : échappement, URLs cliquables, sauts de ligne. */
export function textToHtml(text: string): string {
  const escaped = escapeHtml(text.replace(/\r\n/g, "\n"));
  const linked = escaped.replace(
    /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,
    (url) => `<a href="${url}">${url}</a>`,
  );
  return linked.replace(/\n/g, "<br>\n");
}

/**
 * Retire ce qu'aucun client mail n'exécute et qui fait monter le score spam :
 * scripts, iframes, objets, formulaires, handlers on*, URLs javascript:.
 * Ce n'est pas un sanitizer de sécurité (le HTML est écrit par l'unique
 * utilisateur) mais un garde-fou de délivrabilité.
 */
export function sanitizeSignatureHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    // Paires d'abord (avec leur contenu), puis balises vides ou orphelines.
    .replace(/<(script|iframe|object|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|iframe|object|form|embed|link|meta|base)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  eacute: "é",
  egrave: "è",
  agrave: "à",
  ccedil: "ç",
  copy: "©",
  middot: "·",
  ndash: "–",
  mdash: "—",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

const LT = "\u{E000}";
const GT = "\u{E001}";

/** HTML de signature → texte lisible (liens rendus « texte <url> »). */
export function htmlToText(html: string): string {
  let s = sanitizeSignatureHtml(html)
    .replace(/<(style|head|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi, (_m, _q, href: string, inner: string) => {
      const label = inner.replace(/<[^>]+>/g, "").trim();
      const url = href.replace(/^mailto:/i, "");
      if (!label) return url;
      // Marqueurs : de vrais « < > » seraient avalés par le strip des balises.
      return decodeEntities(label) === decodeEntities(url) ? label : `${label} ${LT}${url}${GT}`;
    })
    // Les images (logo, bannière) n'ont pas d'équivalent texte utile.
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s).split(LT).join("<").split(GT).join(">");
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l, i, arr) => l.length > 0 || (i > 0 && (arr[i - 1] ?? "").length > 0))
    .join("\n")
    .trim();
}

// ─── Lint : ce qui ne « fonctionnera » pas chez le destinataire ─────────────

export type SignatureIssueLevel = "error" | "warning";
export interface SignatureIssue {
  level: SignatureIssueLevel;
  message: string;
}

/**
 * Vérifie la signature contre les limites connues des clients mail (Gmail,
 * Outlook, Apple Mail). Les `error` empêchent l'affichage correct ; les
 * `warning` dégradent le rendu chez une partie des destinataires.
 */
export function lintSignature(html: string): SignatureIssue[] {
  const issues: SignatureIssue[] = [];
  if (!html.trim()) return issues;
  const push = (level: SignatureIssueLevel, message: string) => issues.push({ level, message });

  const imgSrcs = [...html.matchAll(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1/gi)].map((m) => m[2] ?? "");
  for (const src of imgSrcs) {
    if (/^data:/i.test(src)) {
      // Affichée par Gmail web, Apple Mail, iOS ; pas par Outlook sur Windows
      // ni par certaines messageries d'entreprise. Avertissement, pas erreur :
      // à vérifier avec « Tester un mail » vers les messageries visées.
      push(
        "warning",
        "Image intégrée (data:) — affichée par Gmail et Apple Mail, mais pas par Outlook sur Windows ni certaines messageries d'entreprise. Une image hébergée en https:// s'affiche partout.",
      );
      // Gmail tronque les mails de plus de ~102 Ko (« Message tronqué ») : la
      // signature, en fin de mail, disparaît la première.
      if (src.length > 60_000) {
        push("warning", `Image intégrée lourde (~${Math.round((src.length * 3) / 4 / 1024)} Ko) — Gmail tronque les mails au-delà de ~102 Ko, la signature serait coupée.`);
      }
    } else if (/^http:\/\//i.test(src)) {
      push("warning", `Image en http:// (${truncate(src)}) — souvent bloquée ou signalée. Utilise https://.`);
    } else if (!/^https:\/\//i.test(src)) {
      push("error", `Image avec un chemin relatif ou local (${truncate(src)}) — invisible chez le destinataire. URL https:// absolue requise.`);
    }
    if (/\.svg(\?|#|$)/i.test(src)) {
      push("error", "Image SVG — non affichée par Gmail ni Outlook. Utilise PNG ou JPG.");
    }
  }
  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  if (imgTags.some((t) => !/\bwidth\s*=/i.test(t))) {
    push("warning", "Image sans attribut width — Outlook peut l'afficher à sa taille réelle (énorme).");
  }
  if (imgTags.some((t) => !/\balt\s*=/i.test(t))) {
    push("warning", "Image sans alt — rien ne s'affiche quand les images sont bloquées (défaut d'Outlook).");
  }
  if (/<style\b/i.test(html)) {
    push("warning", "Bloc <style> — ignoré par une partie des clients. Préfère les styles inline (style=\"…\").");
  }
  if (/<(script|iframe|object|embed|form)\b/i.test(html)) {
    push("error", "Script, iframe ou formulaire — jamais exécuté par un client mail, retiré à l'envoi.");
  }
  if (/\son[a-z]+\s*=/i.test(html)) {
    push("warning", "Attribut on… (JavaScript) — retiré à l'envoi.");
  }
  if (/<link\b/i.test(html)) {
    push("warning", "Feuille de style externe (<link>) — retirée à l'envoi, non chargée par les clients.");
  }
  if (/\b(display\s*:\s*(flex|grid)|position\s*:\s*(absolute|fixed))/i.test(html)) {
    push("warning", "flex / grid / position — non supportés par Outlook. Utilise un <table> pour la mise en page.");
  }
  if (/<a\b[^>]*href\s*=\s*(["'])\s*(?!https?:|mailto:|tel:)/i.test(html)) {
    push("warning", "Lien qui n'est ni https://, ni mailto:, ni tel: — probablement inopérant.");
  }
  // TextEncoder plutôt que Buffer : le lint tourne aussi dans le navigateur.
  if (new TextEncoder().encode(html).length > 10_000) {
    push("warning", "Signature > 10 Ko — alourdit chaque mail et peut déclencher la troncature Gmail.");
  }
  return issues;
}

function truncate(s: string): string {
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}
