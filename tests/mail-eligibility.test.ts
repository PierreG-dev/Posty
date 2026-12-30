import { describe, it, expect, beforeEach, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { DateTime } from "luxon";

process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";
process.env.MONGODB_DB = "posty_test";

// ─── État partagé ────────────────────────────────────────────────────────────

let metas: Map<string, any> = new Map();
let enqueueCalls: Array<{ companyId: string; step: number }> = [];
let sentSteps: Map<string, { messageId: string; sentAt: Date }> = new Map();

vi.mock("@/modules/mailing/repositories/mail-log-repo", () => ({
  findSentSequenceLogs: vi.fn(async () => sentSteps),
}));

vi.mock("@/modules/mailing/repositories/mail-settings-repo", () => ({
  getMailSettings: vi.fn(async () => ({ sequence: { delays: [5, 9], clientRelanceDays: 60 } })),
}));

vi.mock("@/modules/mailing/repositories/company-meta-repo", () => ({
  listMetaByIds: vi.fn(async (ids: string[]) => {
    const m = new Map<string, any>();
    for (const id of ids) if (metas.has(id)) m.set(id, metas.get(id));
    return m;
  }),
}));

vi.mock("@/modules/mailing/services/enqueue", () => ({
  enqueueSequence: vi.fn(async (company: any, step: number) => {
    enqueueCalls.push({ companyId: company.id, step });
    return { ok: true, duplicate: false, entryId: `id-${enqueueCalls.length}` };
  }),
}));

// ─── Fixtures ────────────────────────────────────────────────────────────────

function twentyMockWithCompanies(items: any[]) {
  return {
    listCompanies: async () => ({ items, nextCursor: null }),
    getCompany: async (id: string) => items.find((c) => c.id === id) ?? null,
    patchCompany: vi.fn(async () => undefined),
    ping: async () => ({ ok: true as const }),
  } as any;
}

function co(overrides: any = {}) {
  return {
    id: "cA",
    name: "Acme",
    status: "PROSPECT",
    isAutoHandled: true,
    toContact: true,
    followupCount: 0,
    lastContactedAt: null,
    nextFollowupAt: null,
    lastMessageId: null,
    messageReferences: null,
    contactEmail: { primaryEmail: "a@acme.io" },
    ...overrides,
  };
}

beforeEach(() => {
  metas = new Map();
  enqueueCalls = [];
  sentSteps = new Map();
  vi.clearAllMocks();
});

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("eligibility — §5.3 CLIENT / PARTENAIRE non enfilés", () => {
  it("CLIENT et PARTENAIRE sont skippés, PROSPECT est enfilé", async () => {
    const twenty = twentyMockWithCompanies([
      co({ id: "cP", status: "PROSPECT" }),
      co({ id: "cC", status: "CLIENT" }),
      co({ id: "cX", status: "PARTENAIRE" }),
    ]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    const r = await runEligibilityTick({ twenty });
    expect(enqueueCalls).toEqual([{ companyId: "cP", step: 0 }]);
    expect(r.enqueued).toBe(1);
    expect(r.skipped).toBe(2);
  });
});

describe("eligibility — meta.paused et hard bounce skippés", () => {
  it("meta.paused=true → skip", async () => {
    metas.set("cA", { paused: true });
    const twenty = twentyMockWithCompanies([co({ id: "cA" })]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    await runEligibilityTick({ twenty });
    expect(enqueueCalls).toHaveLength(0);
  });
  it("meta.bounce.kind=hard → skip", async () => {
    metas.set("cA", { bounce: { kind: "hard" } });
    const twenty = twentyMockWithCompanies([co({ id: "cA" })]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    await runEligibilityTick({ twenty });
    expect(enqueueCalls).toHaveLength(0);
  });
});

describe("eligibility — nextFollowupAt dans le futur skippé", () => {
  it("nextFollowupAt = J+3, today = J → skip", async () => {
    const now = new Date("2026-07-16T09:00:00Z");
    const future = DateTime.fromJSDate(now).plus({ days: 3 }).toUTC().toISO()!;
    const twenty = twentyMockWithCompanies([
      co({ id: "cA", followupCount: 1, nextFollowupAt: future }),
    ]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    await runEligibilityTick({ twenty, now });
    expect(enqueueCalls).toHaveLength(0);
  });
  it("nextFollowupAt = J-1 → enfilé (step = followupCount)", async () => {
    const now = new Date("2026-07-16T09:00:00Z");
    const past = DateTime.fromJSDate(now).minus({ days: 1 }).toUTC().toISO()!;
    const twenty = twentyMockWithCompanies([
      co({ id: "cA", followupCount: 1, nextFollowupAt: past }),
    ]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    await runEligibilityTick({ twenty, now });
    expect(enqueueCalls).toEqual([{ companyId: "cA", step: 1 }]);
  });
});

describe("eligibility — followupCount out of range", () => {
  it("followupCount=3 → skip (sortie de séquence)", async () => {
    const twenty = twentyMockWithCompanies([co({ followupCount: 3 })]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    await runEligibilityTick({ twenty });
    expect(enqueueCalls).toHaveLength(0);
  });
});

describe("eligibility — B1 pagination Twenty", () => {
  it("3 pages → les contacts des 3 pages sont tous scannés", async () => {
    const pages = [
      { items: [co({ id: "p1" })], nextCursor: "c1" },
      { items: [co({ id: "p2" })], nextCursor: "c2" },
      { items: [co({ id: "p3" })], nextCursor: null },
    ];
    const listCompanies = vi.fn(async (opts: any) => {
      const idx = opts?.cursor === "c1" ? 1 : opts?.cursor === "c2" ? 2 : 0;
      return pages[idx]!;
    });
    const twenty = { ...twentyMockWithCompanies([]), listCompanies };
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    const r = await runEligibilityTick({ twenty });
    expect(r.scanned).toBe(3);
    expect(enqueueCalls.map((c) => c.companyId)).toEqual(["p1", "p2", "p3"]);
  });
});

describe("eligibility — B5 réconciliation PATCH Twenty perdu", () => {
  it("step déjà envoyé (mail_log) mais followupCount pas avancé → PATCH rejoué, pas d'enqueue", async () => {
    const sentAt = new Date("2026-07-10T10:30:00Z");
    sentSteps.set("cA:0", { messageId: "<m0@x>", sentAt });
    const twenty = twentyMockWithCompanies([co({ id: "cA", followupCount: 0 })]);
    const { runEligibilityTick } = await import("@/modules/mailing/services/eligibility-tick");
    const r = await runEligibilityTick({ twenty });
    expect(enqueueCalls).toHaveLength(0);
    expect(r.reconciled).toBe(1);
    expect(twenty.patchCompany).toHaveBeenCalledWith(
      "cA",
      expect.objectContaining({ followupCount: 1, lastMessageId: "<m0@x>", lastContactedAt: sentAt.toISOString() }),
    );
  });
});
