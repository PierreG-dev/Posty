import { describe, it, expect } from "vitest";
import { config } from "@/middleware";

// Le matcher Next est une regex de chemin : on vérifie qu'aucune route API
// (même avec un point dans un paramètre dynamique) n'échappe au middleware.
const re = new RegExp(`^${config.matcher[0]}$`);

describe("middleware matcher", () => {
  it("couvre les routes API avec un point dans un paramètre", () => {
    expect(re.test("/api/mailing/inbox/x.y/pause")).toBe(true);
    expect(re.test("/api/mailing/queue/abc.def/cancel")).toBe(true);
    expect(re.test("/mailing/campaigns/a.b")).toBe(true);
  });
  it("laisse passer les assets Next et favicon", () => {
    expect(re.test("/_next/static/chunks/main.js")).toBe(false);
    expect(re.test("/favicon.ico")).toBe(false);
  });
});
