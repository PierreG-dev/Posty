import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  envoisHref,
  legacyLogHref,
  legacyQueueHref,
  parseEnvoisParams,
  typeFilter,
} from "@/modules/mailing/domain/envois";
import { QUEUE_STATUS_LABEL, mailKindLabel, stepLabel } from "@/modules/mailing/domain/labels";
import { MAIL_QUEUE_STATUSES } from "@/modules/mailing/domain/mail-queue";
import { mailingNavItems, mailingStatus } from "@/modules/mailing/ui/nav";

describe("lexique métier", () => {
  it("nomme les mails de séquence sans « step »", () => {
    expect([0, 1, 2].map(stepLabel)).toEqual(["Premier mail", "Relance 1", "Relance 2"]);
    expect(mailKindLabel("campaign", null, "Rentrée")).toBe("Campagne « Rentrée »");
    expect(mailKindLabel("campaign", null)).toBe("Campagne");
  });

  it("a un libellé pour chaque statut de file", () => {
    for (const s of MAIL_QUEUE_STATUSES) expect(QUEUE_STATUS_LABEL[s]).toBeTruthy();
  });
});

describe("Envois — état dans l'URL", () => {
  it("lit les paramètres, valeurs inconnues ignorées", () => {
    expect(parseEnvoisParams({ vue: "echecs", type: "relance1", q: " ifsi ", page: "3" })).toMatchObject({
      vue: "echecs",
      type: "relance1",
      q: "ifsi",
      page: 3,
    });
    expect(parseEnvoisParams({ vue: "x", type: "y", page: "-2" })).toMatchObject({ vue: "programmes", type: null, page: 1 });
  });

  it("URL canonique aller-retour", () => {
    const p = parseEnvoisParams({ vue: "envoyes", type: "premier", q: "lyon", page: "2", simulation: "1" });
    expect(envoisHref(p)).toBe("/mailing/envois?vue=envoyes&type=premier&q=lyon&page=2&simulation=1");
    expect(parseEnvoisParams(Object.fromEntries(new URL(`http://x${envoisHref(p)}`).searchParams))).toEqual(p);
    expect(envoisHref({ vue: "programmes" })).toBe("/mailing/envois");
  });

  it("type → filtre Mongo", () => {
    expect(typeFilter("premier")).toEqual({ kind: "sequence", step: 0 });
    expect(typeFilter("campagne")).toEqual({ kind: "campaign" });
    expect(typeFilter(null)).toEqual({});
  });

  it("redirige les anciennes URLs File et Journal (liens Pushover)", () => {
    expect(legacyQueueHref({ status: "failed", q: "a@b.fr" })).toBe("/mailing/envois?vue=echecs&q=a%40b.fr");
    expect(legacyQueueHref({})).toBe("/mailing/envois");
    expect(legacyQueueHref({ kind: "campaign" })).toBe("/mailing/envois?type=campagne");
    expect(legacyLogHref({})).toBe("/mailing/envois?vue=envoyes");
    expect(legacyLogHref({ kind: "seq0", dryrun: "1", unarchived: "1", page: "2" })).toBe(
      "/mailing/envois?vue=envoyes&type=premier&page=2&simulation=1&non-archives=1",
    );
  });
});

describe("navigation", () => {
  it("groupe les entrées et pointe sur Envois", () => {
    const items = mailingNavItems({ repliesToHandle: 2, failed: 1 });
    expect(new Set(items.map((i) => i.group))).toEqual(new Set(["Au quotidien", "Envois", "Configuration"]));
    expect(items.find((i) => i.href === "/mailing/envois")?.badge).toBe(1);
    expect(items.some((i) => i.href === "/mailing/queue" || i.href === "/mailing/log")).toBe(false);
  });

  it("pastille d'état : suspendu prime sur simulation, rien en envoi réel", () => {
    expect(mailingStatus({ paused: true, dryRun: true })?.label).toBe("Suspendu");
    expect(mailingStatus({ paused: false, dryRun: true })?.label).toBe("Simulation");
    expect(mailingStatus({ paused: false, dryRun: false })).toBeNull();
  });

  it("le guide documente /mailing/envois et ses paramètres", () => {
    const guide = readFileSync(join(process.cwd(), "src/app/(dashboard)/mailing/guide/page.tsx"), "utf8");
    expect(guide).toContain('href: "/mailing/envois"');
    for (const v of ["programmes", "en-cours", "envoyes", "echecs", "annules"]) expect(guide).toContain(v);
    expect(guide).not.toMatch(/href: "\/mailing\/(queue|log)"/);
  });
});

describe("paramètre ?mail= et résumé du rythme", () => {
  it("aller-retour mail ↔ step, valeurs inconnues ignorées", async () => {
    const { stepFromMailParam, mailParamFromStep } = await import("@/modules/mailing/domain/mail-param");
    expect(stepFromMailParam("relance2")).toBe(2);
    expect(stepFromMailParam("x")).toBeNull();
    expect(stepFromMailParam(undefined)).toBeNull();
    expect([0, 1, 2].map((s) => stepFromMailParam(mailParamFromStep(s as 0 | 1 | 2)))).toEqual([0, 1, 2]);
  });

  it("résumé lisible, heures triées", async () => {
    const { cadenceSummary } = await import("@/modules/mailing/domain/cadence");
    expect(
      cadenceSummary({
        dailyCap: 15,
        jitter: { minSeconds: 30, maxSeconds: 90 },
        sendDays: [
          { dayOfWeek: 4, time: "10:30" },
          { dayOfWeek: 2, time: "10:30" },
        ],
        sequence: { delays: [3, 7] },
        blackouts: [],
      } as never),
    ).toBe("15 mails max/jour · mar 10:30, jeu 10:30 · écart 30–90 s");
  });
});
