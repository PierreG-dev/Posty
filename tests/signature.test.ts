import { describe, it, expect } from "vitest";
import {
  composeMessage,
  htmlToText,
  lintSignature,
  sanitizeSignatureHtml,
  textToHtml,
} from "@/modules/mailing/domain/signature";
import { buildMime } from "@/modules/mailing/services/mime-build";
import { parseRawMime } from "@/modules/mailing/services/imap";

const SIG_HTML = `<table cellpadding="0" cellspacing="0"><tr>
<td><img src="https://cdn.example.com/logo.png" width="64" alt="Logo"></td>
<td><strong>Pierre Godino</strong><br>Formateur dev web<br>
<a href="https://pierre-godino.com">pierre-godino.com</a> · <a href="tel:+33600000000">06 00 00 00 00</a></td>
</tr></table>`;

describe("signature — composeMessage", () => {
  it("inactive ou vide → texte brut seul, corps inchangé", () => {
    expect(composeMessage("Bonjour,\n\nCorps.", { enabled: false, html: SIG_HTML, text: "" })).toEqual({
      text: "Bonjour,\n\nCorps.",
      html: null,
    });
    expect(composeMessage("x", { enabled: true, html: "   ", text: "" }).html).toBeNull();
    expect(composeMessage("x", undefined).html).toBeNull();
  });

  it("active → texte avec délimiteur '-- ' + HTML avec corps échappé et signature", () => {
    const m = composeMessage("Bonjour <équipe>,\nVoir https://x.io/a.", {
      enabled: true,
      html: SIG_HTML,
      text: "",
    });
    expect(m.text).toContain("\n\n-- \nPierre Godino");
    expect(m.text).toContain("pierre-godino.com");
    expect(m.html).not.toBeNull();
    expect(m.html).toContain("Bonjour &lt;équipe&gt;,<br>");
    expect(m.html).toContain('<a href="https://x.io/a">https://x.io/a</a>.');
    expect(m.html).toContain('<img src="https://cdn.example.com/logo.png"');
  });

  it("version texte manuelle prioritaire sur la dérivation", () => {
    const m = composeMessage("Corps", { enabled: true, html: SIG_HTML, text: "Pierre — 06 00" });
    expect(m.text.endsWith("-- \nPierre — 06 00\n")).toBe(true);
  });
});

describe("signature — conversions", () => {
  it("htmlToText : sauts de ligne, liens, entités, images retirées", () => {
    const t = htmlToText(
      '<p>Pierre&nbsp;Godino</p><p><a href="mailto:p@x.fr">Écrire</a> &middot; <a href="https://a.fr">https://a.fr</a></p><img src="https://x/l.png" alt="Logo">',
    );
    expect(t).toBe("Pierre Godino\nÉcrire <p@x.fr> · https://a.fr");
  });

  it("textToHtml échappe le HTML du corps", () => {
    expect(textToHtml("<b>1 & 2</b>")).toBe("&lt;b&gt;1 &amp; 2&lt;/b&gt;");
  });

  it("sanitize retire scripts (avec contenu), iframes, on*, javascript:", () => {
    const s = sanitizeSignatureHtml(
      '<b onclick="x()">A</b><script>alert(1)</script><iframe src="https://e"></iframe><a href="javascript:evil()">l</a>',
    );
    expect(s).toBe('<b>A</b><a href="#">l</a>');
  });
});

describe("signature — lint (compatibilité clients mail)", () => {
  it("signature propre → aucune erreur", () => {
    expect(lintSignature(SIG_HTML).filter((i) => i.level === "error")).toEqual([]);
  });

  it("SVG, chemin relatif → erreurs ; data:, http, sans width/alt, flex → warnings", () => {
    const issues = lintSignature(
      '<img src="data:image/png;base64,AAA"><img src="/logo.svg"><img src="http://x.fr/a.png" width="10" alt="a"><div style="display:flex">x</div>',
    );
    const errors = issues.filter((i) => i.level === "error").map((i) => i.message);
    expect(errors.some((m) => m.includes("SVG"))).toBe(true);
    expect(errors.some((m) => m.includes("relatif"))).toBe(true);
    const warns = issues.filter((i) => i.level === "warning").map((i) => i.message);
    expect(warns.some((m) => m.includes("data:"))).toBe(true);
    expect(errors.some((m) => m.includes("data:"))).toBe(false);
    expect(warns.some((m) => m.includes("http://"))).toBe(true);
    expect(warns.some((m) => m.includes("width"))).toBe(true);
    expect(warns.some((m) => m.includes("flex"))).toBe(true);
  });
});

describe("mime-build — multipart/alternative", () => {
  it("html fourni → deux parties, HTML en base64 décodable, parsable par notre scanner", () => {
    const html = composeMessage("Bonjour,", { enabled: true, html: SIG_HTML, text: "" });
    const mime = buildMime({
      from: "me@x.fr",
      to: "you@y.fr",
      subject: "Sujet",
      text: html.text,
      html: html.html,
      messageId: "m1@x.fr",
    });
    const boundary = /boundary="([^"]+)"/.exec(mime)?.[1];
    expect(boundary).toBeTruthy();
    expect(mime).toContain("Content-Type: multipart/alternative;");
    expect(mime).toContain('Content-Type: text/plain; charset="utf-8"');
    expect(mime).toContain('Content-Type: text/html; charset="utf-8"');
    expect(mime.trimEnd().endsWith(`--${boundary}--`)).toBe(true);
    expect(mime.split(/\r\n/).every((l) => l.length <= 998)).toBe(true);

    const htmlPart = mime.split(`--${boundary}`)[2] ?? "";
    const b64 = htmlPart.split("\r\n\r\n")[1]?.replace(/\s+/g, "") ?? "";
    expect(Buffer.from(b64, "base64").toString("utf8")).toContain("Pierre Godino");

    const parsed = parseRawMime(mime, 1);
    expect(parsed.messageId).toBe("m1@x.fr");
    expect(parsed.contentType).toContain("multipart/alternative");
  });

  it("sans html → texte brut seul (comportement historique)", () => {
    const mime = buildMime({ from: "a@b", to: "c@d", subject: "s", text: "t", messageId: "m@x" });
    expect(mime).toMatch(/Content-Type: text\/plain; charset=/);
    expect(mime).not.toContain("multipart");
  });
});

describe("lintSignature — image intégrée lourde", () => {
  it("au-delà de ~45 Ko : avertissement troncature Gmail", () => {
    const big = `<img src="data:image/png;base64,${"A".repeat(80_000)}" width="100" alt="logo">`;
    expect(lintSignature(big).some((i) => i.level === "warning" && i.message.includes("tronque"))).toBe(true);
    const small = '<img src="data:image/png;base64,AAAA" width="100" alt="logo">';
    expect(lintSignature(small).some((i) => i.message.includes("tronque"))).toBe(false);
  });
});
