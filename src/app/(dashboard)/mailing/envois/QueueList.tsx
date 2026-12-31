"use client";

import * as React from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge, Button, Card } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { formatParis } from "@/modules/shared/luxon";
import type { MailQueueStatus } from "@/modules/mailing/domain/mail-queue";
import { INTERRUPTED_HINT, QUEUE_STATUS_LABEL, mailKindLabel, plural } from "@/modules/mailing/domain/labels";

// Types sérialisés (les Date sont ISO en provenance du server component).
export interface SerializableEntry {
  _id: string;
  companyId: string;
  kind: "sequence" | "campaign";
  sequenceStep: number | null;
  campaignId: string | null;
  priority: 1 | 2 | 3;
  subject: string;
  body: string;
  snapshot: { name: string; email: string; greeting: string };
  status: MailQueueStatus;
  attempts: number;
  lastError: string | null;
  cancelReason: string | null;
  test: boolean;
  createdAt: string;
  sentAt: string | null;
  updatedAt: string;
}

const STATUS_TONE: Record<MailQueueStatus, "queued" | "scheduled" | "published" | "failed" | "draft"> = {
  pending: "queued",
  sending: "scheduled",
  sent: "published",
  failed: "failed",
  cancelled: "draft",
};

// Liste des entrées mail_queue (onglets Programmés / En cours / Échecs /
// Annulés de /mailing/envois). Sujet et corps sont figés à l'enfilement.
export function QueueList({
  entries,
  campaignNames,
  empty,
}: {
  entries: SerializableEntry[];
  campaignNames: Record<string, string>;
  empty?: React.ReactNode;
}) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function post(url: string, busy: string, okText: string): Promise<void> {
    setBusyId(busy);
    try {
      const r = await fetch(url, { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { error?: string; cancelled?: number };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      toast({ tone: "success", text: typeof j.cancelled === "number" ? `${okText} (${j.cancelled})` : okText });
      router.refresh();
    } catch (e) {
      toast({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(e: SerializableEntry) {
    const ok = await confirm({
      title: "Annuler cet envoi ?",
      message: `${e.snapshot.name} — « ${e.subject} ». Ce mail pourra être reprogrammé plus tard.`,
      confirmLabel: "Annuler l'envoi",
      cancelLabel: "Garder",
      danger: true,
    });
    if (ok) await post(`/api/mailing/queue/${e._id}/cancel`, e._id, "Envoi annulé");
  }

  async function cancelCompany(e: SerializableEntry) {
    const ok = await confirm({
      title: `Annuler tout ce qui est programmé pour ${e.snapshot.name} ?`,
      message: "Tous les mails programmés pour ce contact (séquence et campagnes) sont annulés.",
      confirmLabel: "Tout annuler",
      cancelLabel: "Garder",
      danger: true,
    });
    if (ok) {
      await post(`/api/mailing/queue/company/${encodeURIComponent(e.companyId)}/cancel`, `c:${e.companyId}`, "Envois annulés");
    }
  }

  async function retry(e: SerializableEntry) {
    if (e.lastError?.startsWith("interrupted")) {
      const ok = await confirm({
        title: "Relancer un envoi interrompu ?",
        message:
          "Le worker s'est arrêté pendant cet envoi : le mail est peut-être déjà parti. Vérifie la boîte d'envoi et le dossier IMAP avant de le renvoyer.",
        confirmLabel: "Renvoyer quand même",
      });
      if (!ok) return;
    }
    await post(`/api/mailing/queue/${e._id}/retry`, e._id, "Reprogrammé");
  }

  if (entries.length === 0) {
    return <Card className="p-8 text-center text-fg-muted text-sm space-y-2">{empty ?? "Aucun mail ici."}</Card>;
  }

  return (
    <div className="space-y-2">
      {entries.map((e) => {
        const expanded = open.has(e._id);
        const what = mailKindLabel(e.kind, e.sequenceStep, e.campaignId ? campaignNames[e.campaignId] : null);
        const interrupted = e.lastError?.startsWith("interrupted") ?? false;
        return (
          <Card key={e._id} className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => toggle(e._id)}
                className="flex items-center gap-2 min-w-0 text-left"
                aria-expanded={expanded}
                aria-label={`${expanded ? "Replier" : "Afficher"} le mail « ${what} » pour ${e.snapshot.name} (${QUEUE_STATUS_LABEL[e.status]})`}
              >
                {expanded ? (
                  <ChevronDown size={14} strokeWidth={1.5} className="shrink-0 text-fg-muted" />
                ) : (
                  <ChevronRight size={14} strokeWidth={1.5} className="shrink-0 text-fg-muted" />
                )}
                <Badge tone={STATUS_TONE[e.status]}>
                  <span title={e.status}>{QUEUE_STATUS_LABEL[e.status]}</span>
                </Badge>
                {e.test ? <Badge tone="accent">test</Badge> : null}
                <span className="text-xs text-fg-muted shrink-0">{what}</span>
                <span className="text-sm font-medium truncate">{e.snapshot.name}</span>
                <span className="text-xs font-mono text-fg-muted truncate">{e.snapshot.email}</span>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                {e.status === "pending" && !e.test ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => void cancelCompany(e)} disabled={busyId !== null}>
                      Tout annuler pour ce contact
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void cancel(e)} disabled={busyId !== null}>
                      Annuler
                    </Button>
                  </>
                ) : null}
                {e.status === "failed" && !e.test ? (
                  <Button size="sm" variant="primary" onClick={() => void retry(e)} disabled={busyId !== null}>
                    Relancer l&apos;envoi
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="text-sm pl-6">{e.subject}</div>
            {expanded ? (
              <pre className="ml-6 text-xs whitespace-pre-wrap font-mono text-fg-muted max-h-96 overflow-y-auto border border-border rounded p-2 bg-bg">
                {e.body}
              </pre>
            ) : null}
            {interrupted ? <div className="pl-6 text-xs text-failed">{INTERRUPTED_HINT}</div> : null}
            {e.lastError ? <div className="pl-6 text-xs text-failed font-mono break-all">{e.lastError}</div> : null}
            {e.cancelReason ? (
              <div className="pl-6 text-xs text-fg-muted font-mono">annulé : {e.cancelReason}</div>
            ) : null}
            <div className="pl-6 text-[11px] text-fg-muted font-mono">
              programmé le {formatParis(new Date(e.createdAt), "dd/LL/yyyy HH:mm")}
              {e.sentAt ? ` · envoyé le ${formatParis(new Date(e.sentAt), "dd/LL/yyyy HH:mm")}` : ""}
              {e.attempts > 0 ? ` · ${plural(e.attempts, "tentative")}` : ""}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
