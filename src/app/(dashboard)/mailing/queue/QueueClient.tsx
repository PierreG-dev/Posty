"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge, Button, Card, Input, Tabs } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { formatParis } from "@/modules/shared/luxon";
import type { MailQueueStatus } from "@/modules/mailing/domain/mail-queue";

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

const STATUS_TABS: Array<{ value: MailQueueStatus; label: string }> = [
  { value: "pending", label: "En attente" },
  { value: "sending", label: "En cours" },
  { value: "sent", label: "Envoyés" },
  { value: "failed", label: "Échecs" },
  { value: "cancelled", label: "Annulés" },
];

const STATUS_TONE: Record<MailQueueStatus, "queued" | "scheduled" | "published" | "failed" | "draft"> = {
  pending: "queued",
  sending: "scheduled",
  sent: "published",
  failed: "failed",
  cancelled: "draft",
};

const PRIORITY_LABEL: Record<1 | 2 | 3, string> = { 1: "relance", 2: "1er contact", 3: "campagne" };

interface Props {
  entries: SerializableEntry[];
  status: MailQueueStatus;
  q: string;
  counts: Record<MailQueueStatus, number>;
  page: number;
  pages: number;
  total: number;
}

function href(status: MailQueueStatus, q: string, page = 1): string {
  const p = new URLSearchParams({ status });
  if (q) p.set("q", q);
  if (page > 1) p.set("page", String(page));
  return `/mailing/queue?${p.toString()}`;
}

export function QueueClient({ entries, status, q, counts, page, pages, total }: Props) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState(q);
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
      message: `${e.snapshot.name} — « ${e.subject} ». Le step pourra être ré-enfilé plus tard.`,
      confirmLabel: "Annuler l'envoi",
      cancelLabel: "Garder",
      danger: true,
    });
    if (ok) await post(`/api/mailing/queue/${e._id}/cancel`, e._id, "Envoi annulé");
  }

  async function cancelCompany(e: SerializableEntry) {
    const ok = await confirm({
      title: `Annuler tout ce qui attend pour ${e.snapshot.name} ?`,
      message: "Toutes les entrées en attente de ce contact (séquence et campagnes) sont annulées.",
      confirmLabel: "Tout annuler",
      cancelLabel: "Garder",
      danger: true,
    });
    if (ok) {
      await post(`/api/mailing/queue/company/${encodeURIComponent(e.companyId)}/cancel`, `c:${e.companyId}`, "Entrées annulées");
    }
  }

  async function retry(e: SerializableEntry) {
    if (e.lastError?.startsWith("interrupted")) {
      const ok = await confirm({
        title: "Réessayer un envoi interrompu ?",
        message:
          "Le worker s'est arrêté pendant cet envoi : le mail est peut-être déjà parti. Vérifie la boîte d'envoi et le dossier IMAP avant de le renvoyer.",
        confirmLabel: "Renvoyer quand même",
      });
      if (!ok) return;
    }
    await post(`/api/mailing/queue/${e._id}/retry`, e._id, "Remis en file");
  }

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">File d&apos;envoi</h1>
          <p className="text-sm text-fg-muted mt-1">
            Sujet et corps sont figés à l&apos;enfilement : ce qui est affiché est ce qui partira (la signature est ajoutée
            à l&apos;envoi). L&apos;historique complet est dans le{" "}
            <Link href="/mailing/log" className="text-accent hover:underline">journal</Link>.
          </p>
        </div>
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            router.push(href(status, search.trim()));
          }}
        >
          <Input type="search" aria-label="Rechercher dans la file (nom, email, sujet), puis Entrée" value={search} onChange={(ev) => setSearch(ev.target.value)} placeholder="Nom, email, sujet…" className="w-64" />
        </form>
      </header>

      <Tabs
        value={status}
        onChange={(v) => router.push(href(v, q))}
        tabs={STATUS_TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))}
      />

      {q ? (
        <p className="text-xs text-fg-muted">
          {total} résultat{total > 1 ? "s" : ""} pour « {q} » ·{" "}
          <Link href={href(status, "")} className="text-accent hover:underline">effacer</Link>
        </p>
      ) : null}

      {entries.length === 0 ? (
        <Card className="p-8 text-center text-fg-muted text-sm">Rien ici.</Card>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => {
            const expanded = open.has(e._id);
            return (
              <Card key={e._id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(e._id)}
                    className="flex items-center gap-2 min-w-0 text-left"
                    aria-expanded={expanded}
                    aria-label={`${expanded ? "Replier" : "Déplier"} le mail pour ${e.snapshot.name} (${e.status})`}
                  >
                    {expanded ? (
                      <ChevronDown size={14} strokeWidth={1.5} className="shrink-0 text-fg-muted" />
                    ) : (
                      <ChevronRight size={14} strokeWidth={1.5} className="shrink-0 text-fg-muted" />
                    )}
                    <Badge tone={STATUS_TONE[e.status]}>{e.status}</Badge>
                    {e.test ? <Badge tone="accent">test</Badge> : null}
                    <span className="text-xs font-mono text-fg-muted shrink-0">
                      {e.kind === "sequence" ? `step ${e.sequenceStep}` : PRIORITY_LABEL[e.priority]}
                    </span>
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
                        Réessayer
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
                {e.lastError ? <div className="pl-6 text-xs text-failed font-mono break-all">{e.lastError}</div> : null}
                {e.cancelReason ? (
                  <div className="pl-6 text-xs text-fg-muted font-mono">annulé : {e.cancelReason}</div>
                ) : null}
                <div className="pl-6 text-[11px] text-fg-muted font-mono">
                  créé {formatParis(new Date(e.createdAt), "dd/LL/yyyy HH:mm")}
                  {e.sentAt ? ` · envoyé ${formatParis(new Date(e.sentAt), "dd/LL/yyyy HH:mm")}` : ""}
                  {e.attempts > 0 ? ` · ${e.attempts} tentative${e.attempts > 1 ? "s" : ""}` : ""}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {pages > 1 ? (
        <nav className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href(status, q, page - 1)} className="text-accent hover:underline">← Précédent</Link>
          ) : (
            <span />
          )}
          <span className="font-mono text-xs text-fg-muted">page {page} / {pages}</span>
          {page < pages ? (
            <Link href={href(status, q, page + 1)} className="text-accent hover:underline">Suivant →</Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
