import { listQueue } from "@/modules/mailing/repositories/mail-queue-repo";
import { listLogs } from "@/modules/mailing/repositories/mail-log-repo";
import { getMeta } from "@/modules/mailing/repositories/company-meta-repo";

// Historique d'un contact (page Contacts, ligne dépliée) : file + journal +
// état Posty, fusionnés du plus récent au plus ancien.

export interface TimelineEvent {
  at: string; // ISO
  kind: "queued" | "sent" | "failed" | "cancelled" | "reply" | "bounce";
  label: string;
  detail: string | null;
}

export async function getContactTimeline(companyId: string): Promise<TimelineEvent[]> {
  const [queue, logs, meta] = await Promise.all([
    listQueue({ companyId, test: false, sort: "recent", limit: 100 }),
    listLogs({ companyId, includeDryRun: true, pageSize: 100 }),
    getMeta(companyId),
  ]);
  const what = (e: { kind: string; sequenceStep: number | null }) =>
    e.kind === "sequence" ? `step ${e.sequenceStep}` : "campagne";

  const events: TimelineEvent[] = [];
  for (const e of queue) {
    if (e.status === "sent") continue; // couvert par le journal
    events.push({
      at: (e.status === "pending" ? e.createdAt : e.updatedAt).toISOString(),
      kind: e.status === "failed" ? "failed" : e.status === "cancelled" ? "cancelled" : "queued",
      label:
        e.status === "pending"
          ? `En file — ${what(e)}`
          : e.status === "sending"
            ? `Envoi en cours — ${what(e)}`
            : e.status === "failed"
              ? `Échec — ${what(e)}`
              : `Annulé — ${what(e)}`,
      detail: e.status === "failed" ? e.lastError : e.status === "cancelled" ? e.cancelReason : e.subject,
    });
  }
  for (const l of logs.items) {
    events.push({
      at: l.sentAt.toISOString(),
      kind: "sent",
      label: `Envoyé — ${what(l)}${l.dryRun ? " (dryRun)" : ""}`,
      detail: l.subject,
    });
  }
  if (meta?.lastReply) {
    events.push({ at: meta.lastReply.at.toISOString(), kind: "reply", label: "Réponse reçue", detail: meta.lastReply.snippet || meta.lastReply.subject });
  }
  if (meta?.bounce) {
    events.push({
      at: meta.bounce.lastAt.toISOString(),
      kind: "bounce",
      label: `${meta.bounce.kind === "hard" ? "Hard" : "Soft"} bounce${meta.bounce.count > 1 ? ` ×${meta.bounce.count}` : ""}`,
      detail: meta.bounce.lastCode,
    });
  }
  return events.sort((a, b) => b.at.localeCompare(a.at));
}
