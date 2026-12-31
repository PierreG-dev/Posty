import { describe, it, expect } from "vitest";
import { normalizeSuppression, suppressionKeysFor, suppressionMatcher } from "@/modules/mailing/domain/suppression";

describe("normalizeSuppression", () => {
  it("adresse → minuscules ; domaine avec ou sans @", () => {
    expect(normalizeSuppression("  Contact@Ecole.FR ")).toEqual({ kind: "email", value: "contact@ecole.fr" });
    expect(normalizeSuppression("@ecole.fr")).toEqual({ kind: "domain", value: "@ecole.fr" });
    expect(normalizeSuppression("ecole.fr")).toEqual({ kind: "domain", value: "@ecole.fr" });
  });

  it("refuse ce qui n'est ni l'un ni l'autre", () => {
    for (const v of ["", "abc", "@", "a@", "@x", "a b@ecole.fr", "ecole"]) expect(normalizeSuppression(v)).toBeNull();
  });
});

describe("suppressionMatcher", () => {
  const isSuppressed = suppressionMatcher([{ value: "stop@lycee.fr" }, { value: "@concurrent.com" }]);
  it("adresse exacte, insensible à la casse", () => {
    expect(isSuppressed("STOP@lycee.fr")).toBe(true);
    expect(isSuppressed("autre@lycee.fr")).toBe(false);
  });
  it("domaine entier, mais pas les sous-chaînes", () => {
    expect(isSuppressed("x@concurrent.com")).toBe(true);
    expect(isSuppressed("x@pasconcurrent.com")).toBe(false);
    expect(isSuppressed(null)).toBe(false);
  });
  it("clés recherchées en base", () => {
    expect(suppressionKeysFor("A@B.fr")).toEqual(["a@b.fr", "@b.fr"]);
  });
});

describe("sécurité — adresse unique, blocage par école", () => {
  it("bareEmail refuse les adresses composites ou avec nom affiché", async () => {
    const { bareEmail } = await import("@/modules/mailing/domain/suppression");
    expect(bareEmail(" A.B+x@Ecole.fr ")).toBe("a.b+x@ecole.fr");
    for (const v of ["a@x.fr,b@y.fr", "a@x.fr;b@y.fr", "Nom <a@x.fr>", "a b@x.fr", "a@@x.fr", "@x.fr", null, ""]) {
      expect(bareEmail(v)).toBeNull();
    }
  });

  it("une école exclue le reste même si son adresse change (companyId)", () => {
    const m = suppressionMatcher([{ value: "ancienne@ecole.fr", companyIds: ["c1", "c3"] }, { value: "company:c4", companyIds: ["c4"] }]);
    expect(m(null, "c3")).toBe(true);
    expect(m("x@y.fr", "c4")).toBe(true);
    expect(m("nouvelle@ecole.fr", "c1")).toBe(true);
    expect(m("nouvelle@ecole.fr", "c2")).toBe(false);
  });
});
