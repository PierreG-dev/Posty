// Extrait lisible d'une réponse entrante, pour /mailing/inbox. Le parseur IMAP
// ne renvoie que le corps MIME brut : on cherche la première partie
// text/plain, on la décode (quoted-printable / base64), puis on coupe
// l'historique cité (« > … », « Le … a écrit : », « De : … »).
// Best-effort : un extrait vide n'empêche rien.

const MAX_LEN = 300;
// Bornes anti-ReDoS / mémoire : le contenu vient d'un expéditeur externe.
const MAX_SOURCE = 64 * 1024; // corps MIME examiné
const MAX_TEXT = 16 * 1024; // texte décodé examiné
const MAX_LINE = 500; // au-delà, une ligne n'est pas testée contre les regex

interface Part {
  headers: Record<string, string>;
  body: string;
}

function splitHeaders(raw: string): Part {
  const norm = raw.replace(/\r\n/g, "\n");
  const sep = norm.indexOf("\n\n");
  const head = sep >= 0 ? norm.slice(0, sep) : "";
  const body = sep >= 0 ? norm.slice(sep + 2) : norm;
  const headers: Record<string, string> = {};
  let last: string | null = null;
  for (const line of head.split("\n")) {
    if (/^[ \t]/.test(line) && last) {
      headers[last] += ` ${line.trim()}`;
      continue;
    }
    const i = line.indexOf(":");
    if (i <= 0) continue;
    last = line.slice(0, i).trim().toLowerCase();
    headers[last] = line.slice(i + 1).trim();
  }
  return { headers, body };
}

function boundaryOf(contentType: string): string | null {
  const m = /boundary="?([^";]+)"?/i.exec(contentType);
  return m?.[1] ?? null;
}

/** Première partie text/plain (récursif sur les multipart imbriqués). */
function findTextPlain(contentType: string, body: string, transferEncoding = ""): Part | null {
  const ct = contentType.toLowerCase();
  if (ct.startsWith("multipart/")) {
    const boundary = boundaryOf(contentType);
    if (!boundary) return null;
    const chunks = body.split(`--${boundary}`).slice(1);
    for (const chunk of chunks) {
      if (chunk.startsWith("--")) break;
      const part = splitHeaders(chunk.replace(/^\r?\n/, ""));
      const found = findTextPlain(part.headers["content-type"] ?? "text/plain", part.body, part.headers["content-transfer-encoding"] ?? "");
      if (found) return found;
    }
    return null;
  }
  if (ct === "" || ct.startsWith("text/plain")) {
    return { headers: { "content-type": contentType, "content-transfer-encoding": transferEncoding }, body };
  }
  return null;
}

function charsetOf(contentType: string): BufferEncoding {
  const m = /charset="?([^";]+)"?/i.exec(contentType);
  const cs = (m?.[1] ?? "utf-8").toLowerCase();
  return cs === "iso-8859-1" || cs === "latin1" || cs === "windows-1252" ? "latin1" : "utf8";
}

function decodeBody(part: Part): string {
  const enc = (part.headers["content-transfer-encoding"] ?? "").toLowerCase();
  const charset = charsetOf(part.headers["content-type"] ?? "");
  if (enc === "base64") {
    return Buffer.from(part.body.replace(/\s+/g, ""), "base64").toString(charset);
  }
  if (enc === "quoted-printable") {
    const bytes: number[] = [];
    const s = part.body.replace(/=\r?\n/g, "");
    for (let i = 0; i < s.length; i++) {
      const c = s[i]!;
      const hex = s.slice(i + 1, i + 3);
      if (c === "=" && /^[0-9A-F]{2}$/i.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
      } else {
        bytes.push(...Buffer.from(c, "utf8"));
      }
    }
    return Buffer.from(bytes).toString(charset);
  }
  return part.body;
}

// Débuts d'historique cité (FR / EN, clients courants). Appliquées à une
// ligne déjà trim et bornée à MAX_LINE ; quantificateurs bornés, pas
// d'ambiguïté en fin de motif (anti-ReDoS).
const QUOTE_HEADER = [
  /^le .{1,300} a écrit ?:?$/i,
  /^on .{1,300} wrote ?:?$/i,
  /^-{2,10} ?(message d'origine|original message|forwarded message)/i,
  /^(de|from) ?: ?\S/i,
  /^_{5}/,
];

export function stripQuoted(text: string): string {
  const out: string[] = [];
  for (const raw of text.slice(0, MAX_TEXT).replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (line.startsWith(">")) break;
    const t = line.trim();
    if (t.length <= MAX_LINE && QUOTE_HEADER.some((re) => re.test(t))) break;
    // Délimiteur de signature (RFC 3676) « -- » : la signature du prospect
    // n'aide pas. Comparé après trimEnd (l'espace final est souvent perdu).
    if (line === "--") break;
    out.push(line);
  }
  return out.join("\n").trim();
}

export function extractReplySnippet(msg: { contentType: string; body: string; headers?: Record<string, string> }): string {
  try {
    const part = findTextPlain(
      msg.contentType.slice(0, 1000),
      msg.body.slice(0, MAX_SOURCE),
      msg.headers?.["content-transfer-encoding"] ?? "",
    );
    if (!part) return "";
    const text = stripQuoted(decodeBody(part)).replace(/\n{3,}/g, "\n\n");
    return text.length > MAX_LEN ? `${text.slice(0, MAX_LEN - 1).trimEnd()}…` : text;
  } catch {
    return "";
  }
}
