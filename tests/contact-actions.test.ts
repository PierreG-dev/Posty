import { describe, it, expect, beforeEach, vi } from "vitest";

process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";
process.env.TWENTY_API_URL = "https://crm.example.fr/rest";

const calls: string[] = [];
let metas: any[] = [];

// « Ne plus contacter » : liste contrôlée par les tests (jamais de Mongo).
let suppressedValues: string[] = [];
vi.mock("@/modules/mailing/repositories/suppressions-repo", () => ({
  addSuppression: vi.fn(async (s: { value: string }) => {
    calls.push(`suppress:${s.value}`);
    return s;
  }),
  findSuppressionFor: vi.fn(async (email: string) => {
    const e = email.toLowerCase();
    const d = `@${e.split("@")[1] ?? ""}`;
    const v = suppressedValues.find((x) => x === e || x === d);
    return v ? { _id: "s1", kind: v.startsWith("@") ? "domain" : "email", value: v, reason: "", companyId: null, createdAt: new Date() } : null;
  }),
  listSuppressions: vi.fn(async () => suppressedValues.map((value, i) => ({ _id: `s${i}`, value }))),
}));

vi.mock("@/modules/mailing/repositories/company-meta-repo", () => ({
  setPaused: vi.fn(async (id: string, paused: boolean, reason: string | null) => {
    calls.push(`setPaused:${id}:${paused}:${reason}`);
  }),
  setBounce: vi.fn(async (id: string, b: unknown) => {
    calls.push(`setBounce:${id}:${b === null ? "null" : "set"}`);
  }),
  markPromoted: vi.fn(async (id: string) => {
    calls.push(`promoted:${id}`);
  }),
  listMeta: vi.fn(async (f: any) =>
    metas.filter((m) => (f.bounceKind ? m.bounce?.kind === f.bounceKind : m.paused && m.pausedReason === f.pausedReason)),
  ),
}));
vi.mock("@/modules/mailing/repositories/mail-queue-repo", () => ({
  cancelPendingForCompany: vi.fn(async (id: string, reason: string) => {
    calls.push(`cancel:${id}:${reason}`);
    return 2;
  }),
}));

function twenty(fail = false) {
  return {
    getCompany: vi.fn(async (id: string) => {
      if (fail) throw new Error("down");
      return { id, name: `Nom ${id}`, contactEmail: { primaryEmail: `${id}@x.fr` } };
    }),
    patchCompany: vi.fn(async (id: string, patch: any) => {
      if (fail) throw new Error("Twenty 500");
      calls.push(`patch:${id}:${JSON.stringify(patch)}`);
    }),
    listCompanies: vi.fn(),
    ping: vi.fn(),
  } as any;
}

beforeEach(() => {
  calls.length = 0;
  metas = [];
  vi.clearAllMocks();
});

describe("contact-actions", () => {
  it("reactivateBounced : PATCH isAutoHandled=true PUIS efface le bounce", async () => {
    const { reactivateBounced } = await import("@/modules/mailing/services/contact-actions");
    expect(await reactivateBounced("c1", { twenty: twenty() })).toEqual({ ok: true });
    expect(calls).toEqual(['patch:c1:{"isAutoHandled":true}', "setBounce:c1:null"]);
  });

  it("reactivateBounced : Twenty en échec → 502, bounce conservé", async () => {
    const { reactivateBounced } = await import("@/modules/mailing/services/contact-actions");
    const r = await reactivateBounced("c1", { twenty: twenty(true) });
    expect(r).toMatchObject({ ok: false, status: 502 });
    expect(calls).toEqual([]);
  });

  it("promoteToClient : PATCH CLIENT, lève la pause, note la date (stats)", async () => {
    const { promoteToClient } = await import("@/modules/mailing/services/contact-actions");
    expect(await promoteToClient("c1", { twenty: twenty() })).toEqual({ ok: true });
    expect(calls).toEqual(['patch:c1:{"status":"CLIENT"}', "setPaused:c1:false:null", "promoted:c1"]);
  });

  it("promoteToClient : Twenty en échec → rien n'est noté", async () => {
    const { promoteToClient } = await import("@/modules/mailing/services/contact-actions");
    expect(await promoteToClient("c1", { twenty: twenty(true) })).toMatchObject({ ok: false, status: 502 });
    expect(calls).toEqual([]);
  });

  it("promoteToClient sans Twenty → 503", async () => {
    const { promoteToClient } = await import("@/modules/mailing/services/contact-actions");
    expect(await promoteToClient("c1", { twenty: null })).toMatchObject({ ok: false, status: 503 });
  });

  it("pauseManually : pause 'manual' + annule les entrées en attente", async () => {
    const { pauseManually } = await import("@/modules/mailing/services/contact-actions");
    const r = await pauseManually("c1");
    expect(r).toMatchObject({ ok: true, cancelled: 2 });
    expect(calls).toEqual(["setPaused:c1:true:manual", "cancel:c1:manual_pause"]);
  });

  it("twentyCompanyUrl : origine de TWENTY_API_URL + /object/company/<id>", async () => {
    const { twentyCompanyUrl } = await import("@/modules/mailing/services/contact-actions");
    expect(twentyCompanyUrl("abc")).toBe("https://crm.example.fr/object/company/abc");
  });

  it("loadInbox : enrichit nom/email, tolère un Twenty en panne", async () => {
    metas = [{ companyId: "r1", paused: true, pausedReason: "reply", bounce: null, pausedAt: null }];
    const { loadInbox } = await import("@/modules/mailing/services/contact-actions");
    const ok = await loadInbox({ twenty: twenty() });
    expect(ok.replies[0]).toMatchObject({ name: "Nom r1", email: "r1@x.fr" });
    const ko = await loadInbox({ twenty: twenty(true) });
    expect(ko.replies[0]).toMatchObject({ name: "r1", email: null });
    expect(ko.twentyError).not.toBeNull();
  });
  it("suppressContact : ajoute l'adresse normalisée, annule la file, sort de la boîte", async () => {
    const { suppressContact } = await import("@/modules/mailing/services/contact-actions");
    const t = twenty();
    t.getCompany = vi.fn(async (id: string) => ({ id, name: "X", contactEmail: { primaryEmail: "Contact@Ecole.FR" } }));
    expect(await suppressContact("c1", "", { twenty: t })).toMatchObject({ ok: true, cancelled: 2, value: "contact@ecole.fr" });
    expect(calls).toEqual(["suppress:contact@ecole.fr", "cancel:c1:suppressed", "setPaused:c1:false:null"]);
  });

  it("suppressContact : sans adresse exploitable → entrée « école », la demande n'est pas perdue", async () => {
    const { suppressContact } = await import("@/modules/mailing/services/contact-actions");
    for (const contactEmail of [null, { primaryEmail: "a@x.fr, b@y.fr" }]) {
      calls.length = 0;
      const t = twenty();
      t.getCompany = vi.fn(async (id: string) => ({ id, name: "X", contactEmail }));
      expect(await suppressContact("c1", "", { twenty: t })).toMatchObject({ ok: true, value: "company:c1" });
      expect(calls).toEqual(["suppress:company:c1", "cancel:c1:suppressed", "setPaused:c1:false:null"]);
    }
  });

  it("loadInbox : un contact « Ne plus contacter » n'apparaît plus", async () => {
    const { loadInbox } = await import("@/modules/mailing/services/contact-actions");
    metas = [{ companyId: "c1", paused: true, pausedReason: "reply" }, { companyId: "c2", paused: true, pausedReason: "reply" }];
    suppressedValues = ["c1@x.fr"];
    const r = await loadInbox({ twenty: twenty() });
    suppressedValues = [];
    expect(r.replies.map((x) => x.meta.companyId)).toEqual(["c2"]);
  });
});
