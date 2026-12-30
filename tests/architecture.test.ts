import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Redondant avec la règle ESLint no-restricted-imports, mais un test est plus
// visible dans le log CI et documente la contrainte.

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("architecture", () => {
  it("modules/shared n'importe rien de modules/mailing (couche basse)", () => {
    const root = path.resolve(__dirname, "../src/modules/shared");
    const offenders = walk(root).filter((f) =>
      /from\s+["'][^"']*modules\/mailing/.test(readFileSync(f, "utf8")),
    );
    expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
  });

  it("plus aucune trace du module LinkedIn retiré", () => {
    expect(existsSync(path.resolve(__dirname, "../src/modules/linkedin"))).toBe(false);
    const src = path.resolve(__dirname, "../src");
    const offenders = walk(src).filter((f) => /modules\/linkedin|api\/linkedin/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => path.relative(src, f))).toEqual([]);
  });
});
