import { describe, it, expect } from "vitest";
import { extractReplySnippet, stripQuoted } from "@/modules/mailing/domain/reply-snippet";

describe("extractReplySnippet", () => {
  it("text/plain simple : coupe l'historique cité « Le … a écrit : »", () => {
    const s = extractReplySnippet({
      contentType: "text/plain; charset=utf-8",
      body: "Bonjour Pierre,\n\nOui, appelons-nous jeudi.\n\nLe mar. 14 juil. 2026, Pierre <p@x.fr> a écrit :\n> Bonjour l'équipe",
    });
    expect(s).toBe("Bonjour Pierre,\n\nOui, appelons-nous jeudi.");
  });

  it("multipart/alternative : prend la partie texte et décode le quoted-printable", () => {
    const body = [
      "--b1",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "Tr=C3=A8s int=C3=A9ress=C3=A9, envoyez-moi une propo=",
      "sition.",
      "",
      "On Tue, Jul 14, 2026 at 10:30 Pierre wrote:",
      "> hello",
      "--b1",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>Très intéressé</p>",
      "--b1--",
    ].join("\r\n");
    const s = extractReplySnippet({ contentType: 'multipart/alternative; boundary="b1"', body });
    expect(s).toBe("Très intéressé, envoyez-moi une proposition.");
  });

  it("base64 + multipart imbriqué (mixed > alternative)", () => {
    const inner = Buffer.from("Merci, pas pour le moment.", "utf8").toString("base64");
    const body = [
      "--outer",
      'Content-Type: multipart/alternative; boundary="inner"',
      "",
      "--inner",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      inner,
      "--inner--",
      "--outer--",
    ].join("\n");
    expect(extractReplySnippet({ contentType: 'multipart/mixed; boundary="outer"', body })).toBe("Merci, pas pour le moment.");
  });

  it("HTML seul → vide (best-effort), tronqué à 300", () => {
    expect(extractReplySnippet({ contentType: "text/html", body: "<p>x</p>" })).toBe("");
    const long = "a".repeat(500);
    expect(extractReplySnippet({ contentType: "text/plain", body: long }).length).toBe(300);
  });

  it("stripQuoted : signature et « De : » coupent", () => {
    expect(stripQuoted("Ok\n-- \nJean")).toBe("Ok");
    expect(stripQuoted("Ok pour moi\n\nDe : Pierre\nEnvoyé : …")).toBe("Ok pour moi");
  });
});

describe("reply-snippet — bornes (contenu externe)", () => {
  it("ligne géante sans « wrote » : traitée vite (pas de ReDoS)", () => {
    const evil = "on " + "a ".repeat(200_000);
    const t0 = Date.now();
    const s = extractReplySnippet({ contentType: "text/plain", body: `${evil}\nsuite` });
    expect(Date.now() - t0).toBeLessThan(200);
    expect(s.length).toBeLessThanOrEqual(300);
  });
});
