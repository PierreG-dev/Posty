import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DateTime } from "luxon";
import {
  applyTwentyAfterSend,
  buildAfterSendPatch,
} from "@/modules/mailing/services/twenty-patch-after-send";
import { logger } from "@/modules/shared/logger";

const baseSettings = {
  _id: "singleton" as const,
  sendDays: [],
  dailyCap: 25,
  blackouts: [],
  jitter: { minSeconds: 0, maxSeconds: 0 },
  sequence: { delays: [5, 9], clientRelanceDays: 60 },
  smtp: { host: "", port: 587, secure: false, user: "", pass: "", from: "" },
  imap: { host: "", port: 993, user: "", pass: "", archiveFolder: "Posty", inboxFolder: "INBOX", spamFolder: "Spam" },
  twenty: { apiUrl: "" },
  greeting: { model: "x", temperature: 0, maxTokens: 100, systemPrompt: "" },
  signature: { enabled: false, html: "", text: "" },
  bccLogs: null,
  paused: false,
  dryRun: false,
  updatedAt: new Date(),
};

function co(overrides: any = {}) {
  return {
    id: "cA",
    name: "Acme",
    status: "PROSPECT" as const,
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

describe("buildAfterSendPatch", () => {
  it("step 0 → next = now + delays[0] = 5 j, toContact=false, PATCH exhaustif", () => {
    const sentAt = new Date("2026-07-16T12:00:00Z");
    const patch = buildAfterSendPatch({
      company: co({ followupCount: 0, messageReferences: null }),
      step: 0,
      messageId: "<a>",
      sentAt,
      settings: baseSettings,
    });
    expect(patch.followupCount).toBe(1);
    expect(patch.lastMessageId).toBe("<a>");
    expect(patch.toContact).toBe(false);
    expect(patch.messageReferences).toBe("<a>");
    const next = DateTime.fromISO(patch.nextFollowupAt!);
    expect(next.diff(DateTime.fromJSDate(sentAt), "days").days).toBeCloseTo(5, 0);
  });

  it("step 1 → next = now + delays[1] = 9 j", () => {
    const sentAt = new Date("2026-07-16T12:00:00Z");
    const patch = buildAfterSendPatch({
      company: co({ followupCount: 1 }),
      step: 1,
      messageId: "<b>",
      sentAt,
      settings: baseSettings,
    });
    expect(patch.followupCount).toBe(2);
    const next = DateTime.fromISO(patch.nextFollowupAt!);
    expect(next.diff(DateTime.fromJSDate(sentAt), "days").days).toBeCloseTo(9, 0);
  });

  it("step 2 → PAS de nextFollowupAt (fin de séquence)", () => {
    const patch = buildAfterSendPatch({
      company: co({ followupCount: 2 }),
      step: 2,
      messageId: "<c>",
      sentAt: new Date(),
      settings: baseSettings,
    });
    expect(patch.followupCount).toBe(3);
    expect(patch.nextFollowupAt).toBeUndefined();
  });

  it("messageReferences existant est préservé et concaténé", () => {
    const patch = buildAfterSendPatch({
      company: co({ messageReferences: "<prev1> <prev2>" }),
      step: 1,
      messageId: "<new>",
      sentAt: new Date(),
      settings: baseSettings,
    });
    expect(patch.messageReferences).toBe("<prev1> <prev2> <new>");
  });

  it("followupCount déterministe : step 0 stampe 1 même si Twenty a fc=5 (drift externe)", () => {
    // Cas Next Forma : un tiers a écrit followupCount avant le PATCH Posty.
    // Le patch DOIT reposer la valeur attendue (step+1), pas incrémenter la
    // valeur lue. Sinon on dérive à chaque envoi.
    const patch = buildAfterSendPatch({
      company: co({ followupCount: 5 }),
      step: 0,
      messageId: "<x>",
      sentAt: new Date(),
      settings: baseSettings,
    });
    expect(patch.followupCount).toBe(1);
  });
});

describe("applyTwentyAfterSend — drift detection", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    warnSpy.mockRestore();
  });

  function makeTwenty() {
    const calls: Array<{ id: string; patch: unknown }> = [];
    return {
      calls,
      client: {
        async listCompanies() {
          return { items: [], nextCursor: null };
        },
        async getCompany() {
          return null;
        },
        async patchCompany(id: string, patch: unknown) {
          calls.push({ id, patch });
        },
        async ping() {
          return { ok: true } as const;
        },
      },
    };
  }

  it("log warn quand company.followupCount != step", async () => {
    const t = makeTwenty();
    await applyTwentyAfterSend(t.client, {
      company: co({ followupCount: 3 }),
      step: 0,
      messageId: "<x>",
      sentAt: new Date(),
      settings: baseSettings,
    });
    expect(warnSpy).toHaveBeenCalledWith(
      "mailing.twenty.followup_drift",
      expect.objectContaining({ companyId: "cA", step: 0, expected: 0, actual: 3 }),
    );
    expect(t.calls).toHaveLength(1);
  });

  it("pas de warn quand company.followupCount === step", async () => {
    const t = makeTwenty();
    await applyTwentyAfterSend(t.client, {
      company: co({ followupCount: 1 }),
      step: 1,
      messageId: "<x>",
      sentAt: new Date(),
      settings: baseSettings,
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
