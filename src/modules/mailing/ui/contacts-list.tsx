"use client";

import * as React from "react";
import { ChevronDown, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Select } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { formatParis } from "@/modules/shared/luxon";
import type { TwentyCompany, CompanyStatus } from "@/modules/mailing/twenty/types";
import type { CompanyMeta } from "@/modules/mailing/domain/company-meta";
import type { TimelineEvent } from "@/modules/mailing/services/contact-timeline";
import { ContactActionButtons } from "./contact-action-buttons";
import type { ContactFilters, StateFilter } from "@/modules/mailing/domain/contact-filters";
import { BOUNCE_LABEL, COMPANY_STATUS_LABEL, TECH_TERM, handlingLabel, stepLabel } from "@/modules/mailing/domain/labels";

export type ContactRow = TwentyCompany & {
  meta: CompanyMeta | null;
  /** Mail programmé (pending/sending) : « Relance 1 », « Campagne »… */
  queued: string | null;
  twentyUrl: string | null;
};

const PAGE = 100;

export function ContactsList({
  initial,
  truncated,
  initialFilters,
}: {
  initial: ContactRow[];
  truncated: boolean;
  initialFilters: ContactFilters;
}) {
  const [rows, setRows] = React.useState<ContactRow[]>(initial);
  const [statusFilter, setStatusFilter] = React.useState<CompanyStatus | "ALL">(initialFilters.status);
  const [stateFilter, setStateFilter] = React.useState<StateFilter>(initialFilters.state);
  const [q, setQ] = React.useState(initialFilters.q);

  // Reflète les filtres dans l'URL sans recharger la page.
  React.useEffect(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (statusFilter !== "ALL") p.set("statut", statusFilter);
    if (stateFilter !== "ALL") p.set("etat", stateFilter);
    const s = p.toString();
    window.history.replaceState(null, "", s ? `/mailing/contacts?${s}` : "/mailing/contacts");
  }, [q, statusFilter, stateFilter]);
  const [shown, setShown] = React.useState(PAGE);

  // La liste vient du serveur : on la resynchronise après router.refresh().
  React.useEffect(() => setRows(initial), [initial]);

  const visible = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (stateFilter === "AUTO" && !r.isAutoHandled) return false;
      if (stateFilter === "MANUAL" && r.isAutoHandled) return false;
      if (stateFilter === "PAUSED" && !r.meta?.paused) return false;
      if (stateFilter === "BOUNCE" && !r.meta?.bounce) return false;
      if (stateFilter === "QUEUED" && !r.queued) return false;
      if (needle) {
        const hay = `${r.name} ${r.contactEmail?.primaryEmail ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, stateFilter, q]);

  React.useEffect(() => setShown(PAGE), [statusFilter, stateFilter, q]);

  function onMetaChanged(id: string, meta: CompanyMeta) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, meta } : r)));
  }

  return (
    <div className="p-8 space-y-4 max-w-6xl">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Contacts</h1>
        <span className="text-xs text-fg-muted font-mono">{rows.length} dans Twenty</span>
      </header>

      {truncated ? (
        <Alert tone="warning">Liste tronquée : Twenty contient plus de contacts que le plafond d&apos;affichage.</Alert>
      ) : null}
      {rows.length === 0 ? <Alert tone="info">Aucun contact — vérifie la connexion Twenty dans les réglages.</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Rechercher un contact par nom ou email"
          placeholder="Nom ou email…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
        <Select aria-label="Filtrer par statut Twenty" className="w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as CompanyStatus | "ALL")}>
          <option value="ALL">Tous statuts</option>
          <option value="PROSPECT">Prospects</option>
          <option value="CLIENT">Clients</option>
          <option value="PARTENAIRE">Partenaires</option>
        </Select>
        <Select aria-label="Filtrer par état" className="w-52" value={stateFilter} onChange={(e) => setStateFilter(e.target.value as StateFilter)}>
          <option value="ALL">Tous états</option>
          <option value="AUTO">Suivi automatique</option>
          <option value="MANUAL">Suivi manuel</option>
          <option value="QUEUED">Mail programmé</option>
          <option value="PAUSED">Suspendus</option>
          <option value="BOUNCE">Adresse invalide / rejet</option>
        </Select>
        <span className="text-xs text-fg-muted ml-auto font-mono">{visible.length} contacts</span>
      </div>

      <Card className="divide-y divide-border">
        {visible.slice(0, shown).map((r) => (
          <ContactRowView key={r.id} row={r} onMetaChanged={onMetaChanged} />
        ))}
      </Card>
      {visible.length > shown ? (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => setShown((s) => s + PAGE)}>
            Afficher plus ({visible.length - shown} restants)
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function sequenceState(row: ContactRow): string {
  if (row.status !== "PROSPECT") return `pas de séquence (${row.status ? COMPANY_STATUS_LABEL[row.status].toLowerCase() : "sans statut"})`;
  if (!row.isAutoHandled) return "pas de séquence (suivi manuel)";
  if (row.followupCount >= 3) return "séquence terminée";
  if (row.nextFollowupAt) {
    const next = formatParis(new Date(row.nextFollowupAt), "dd/LL/yyyy");
    return `${stepLabel(row.followupCount)} prévu à partir du ${next}`;
  }
  return `${stepLabel(row.followupCount)} à envoyer`;
}

function ContactRowView({
  row,
  onMetaChanged,
}: {
  row: ContactRow;
  onMetaChanged: (id: string, meta: CompanyMeta) => void;
}) {
  const { toast } = useFeedback();
  const [greeting, setGreeting] = React.useState<string>(row.meta?.greeting ?? "");
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [timeline, setTimeline] = React.useState<TimelineEvent[] | null>(null);
  const dirty = greeting !== (row.meta?.greeting ?? "");

  React.useEffect(() => setGreeting(row.meta?.greeting ?? ""), [row.meta?.greeting]);

  async function greetingCall(method: "PUT" | "POST") {
    setBusy(true);
    try {
      const res = await fetch(`/api/mailing/contacts/${encodeURIComponent(row.id)}/greeting`, {
        method,
        headers: method === "PUT" ? { "Content-Type": "application/json" } : undefined,
        body: method === "PUT" ? JSON.stringify({ greeting: greeting.trim() }) : undefined,
      });
      const j = (await res.json().catch(() => ({}))) as { meta?: CompanyMeta; error?: string };
      if (!res.ok || !j.meta) throw new Error(j.error ?? `HTTP ${res.status}`);
      onMetaChanged(row.id, j.meta);
      toast({ tone: "success", text: method === "PUT" ? "Salutation enregistrée" : "Salutation régénérée" });
    } catch (e) {
      toast({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && timeline === null) {
      const r = await fetch(`/api/mailing/contacts/${encodeURIComponent(row.id)}/timeline`);
      const j = (await r.json().catch(() => ({}))) as { events?: TimelineEvent[] };
      setTimeline(j.events ?? []);
    }
  }

  const paused = row.meta?.paused ?? false;

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-start gap-4">
        <button type="button" onClick={() => void toggleOpen()} className="mt-0.5 text-fg-muted hover:text-fg" aria-expanded={open} aria-label={`${open ? "Masquer" : "Afficher"} l'historique de ${row.name}`}>
          {open ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
        </button>
        <div className="w-72 min-w-0 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium truncate">{row.name}</span>
            {row.twentyUrl ? (
              <a href={row.twentyUrl} target="_blank" rel="noreferrer" className="text-fg-muted hover:text-accent" title="Ouvrir dans Twenty" aria-label={`Ouvrir ${row.name} dans Twenty`}>
                <ExternalLink size={13} strokeWidth={1.5} />
              </a>
            ) : null}
          </div>
          <div className="text-xs font-mono text-fg-muted truncate">
            {row.contactEmail?.primaryEmail ?? <span className="italic">sans email</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {row.status ? <Badge tone="neutral">{COMPANY_STATUS_LABEL[row.status]}</Badge> : null}
            <Badge tone={row.isAutoHandled ? "accent" : "draft"}>
              <span title={TECH_TERM.handling}>{handlingLabel(row.isAutoHandled)}</span>
            </Badge>
            {row.queued ? <Badge tone="queued">programmé · {row.queued}</Badge> : null}
            {paused ? <Badge tone="failed">{row.meta?.pausedReason === "reply" ? "a répondu" : "suspendu"}</Badge> : null}
            {row.meta?.bounce ? <Badge tone="failed">{BOUNCE_LABEL[row.meta.bounce.kind]}</Badge> : null}
          </div>
          <div className="mt-1 text-[11px] text-fg-muted">{sequenceState(row)}</div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex gap-2">
            <Input aria-label={`Salutation de ${row.name}`} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder="Salutation (pas encore générée)" />
            <Button size="sm" variant="primary" disabled={busy || !dirty || !greeting.trim()} onClick={() => void greetingCall("PUT")}>
              Enregistrer
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void greetingCall("POST")} title="Régénérer via l'IA" aria-label={`Régénérer la salutation de ${row.name} via l'IA`}>
              <RefreshCw size={14} strokeWidth={1.5} />
            </Button>
          </div>
          <div className="text-[10px] font-mono text-fg-muted mt-1">
            {row.meta?.greetingEditedByHuman ? "écrite à la main" : row.meta?.greeting ? "générée par l'IA" : "vide — générée avant le premier mail"}
          </div>
        </div>

        <div className="shrink-0">
          <ContactActionButtons companyId={row.id} actions={paused ? ["resume"] : ["pause"]} />
        </div>
      </div>

      {open ? (
        <div className="ml-8 rounded-md border border-border bg-bg p-3">
          {timeline === null ? (
            <p className="text-xs text-fg-muted">Chargement…</p>
          ) : timeline.length === 0 ? (
            <p className="text-xs text-fg-muted">Aucun envoi pour ce contact.</p>
          ) : (
            <ul className="space-y-1.5">
              {timeline.map((ev, i) => (
                <li key={i} className="flex gap-3 text-xs">
                  <span className="font-mono text-fg-muted w-28 shrink-0">{formatParis(new Date(ev.at), "dd/LL/yy HH:mm")}</span>
                  <span
                    className={
                      ev.kind === "sent"
                        ? "text-published"
                        : ev.kind === "failed" || ev.kind === "bounce"
                          ? "text-failed"
                          : ev.kind === "reply"
                            ? "text-accent"
                            : "text-fg"
                    }
                  >
                    {ev.label}
                  </span>
                  {ev.detail ? <span className="text-fg-muted truncate">{ev.detail}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
