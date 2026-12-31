import { describe, it, expect } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import { parseContactFilters } from "@/modules/mailing/domain/contact-filters";

// Un agent navigateur (Claude in Chrome) s'appuie sur l'arbre d'accessibilité :
// un champ doit avoir un libellé relié et ses aides doivent être décrites.

function attr(html: string, tag: string, name: string): string | null {
  const m = new RegExp(`<${tag}[^>]*\\s${name}="([^"]*)"`).exec(html);
  return m?.[1] ?? null;
}

describe("Field — libellé relié au contrôle", () => {
  it("label[for] = input[id], aide reliée par aria-describedby", () => {
    const html = renderToStaticMarkup(
      React.createElement(Field, { label: "Host", hint: "ex. smtp.ovh.net", children: React.createElement(Input, { value: "", readOnly: true }) }),
    );
    const forId = attr(html, "label", "for");
    expect(forId).toBeTruthy();
    expect(attr(html, "input", "id")).toBe(forId);
    const desc = attr(html, "input", "aria-describedby");
    expect(desc).toBeTruthy();
    expect(html).toContain(`id="${desc}"`);
  });

  it("erreur → aria-invalid + role=alert ; id existant conservé", () => {
    const html = renderToStaticMarkup(
      React.createElement(Field, { label: "Corps", error: "Requis", children: React.createElement(Textarea, { id: "corps", value: "", readOnly: true }) }),
    );
    expect(attr(html, "label", "for")).toBe("corps");
    expect(attr(html, "textarea", "aria-invalid")).toBe("true");
    expect(html).toContain('role="alert"');
  });

  it("groupe <div> : pas de for (le libellé ne vise pas un div)", () => {
    const html = renderToStaticMarkup(
      React.createElement(Field, { label: "Créneaux", children: React.createElement("div", null, "…") }),
    );
    expect(attr(html, "label", "for")).toBeNull();
  });
});

describe("parseContactFilters — état dans l'URL", () => {
  it("lit q / statut / etat, insensible à la casse, valeurs inconnues ignorées", () => {
    expect(parseContactFilters({ q: "lyon", statut: "prospect", etat: "queued" })).toEqual({ q: "lyon", status: "PROSPECT", state: "QUEUED", fiche: null });
    expect(parseContactFilters({ statut: "x", etat: "y" })).toEqual({ q: "", status: "ALL", state: "ALL", fiche: null });
  });
});
