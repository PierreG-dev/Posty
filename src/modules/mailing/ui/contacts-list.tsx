"use client";

import * as React from "react";
import { ChevronRight, ExternalLink, RefreshCw, X } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, Select } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { cn } from "@/modules/shared/ui/cn";
import { formatParis } from "@/modules/shared/luxon";
import type { TwentyCompany, CompanyStatus } from "@/modules/mailing/twenty/types";
import type { CompanyMeta } from "@/modules/mailing/domain/company-meta";
import type { TimelineEvent } from "@/modules/mailing/services/contact-timeline";
import { contactsHref, type ContactFilters, type StateFilter } from "@/modules/mailing/domain/contact-filters";
import { contactStatus, lastMailLabel, softBounceNote, type ContactTone } from "@/modules/mailing/domain/contact-status";
import { COMPANY_STATUS_LABEL, TECH_TERM, handlingLabel } from "@/modules/mailing/domain/labels";
import { ContactActionButtons, type ContactAction } from "./contact-action-buttons";

export type ContactRow = TwentyCompany & {
  meta: CompanyMeta | null;
  /** Mail programmé (pending/sending) : « Relance 1 », « Campagne »… */
  queued: string | null;
  twentyUrl: string | null;
  /** Adresse (ou domaine) dans « Ne plus contacter ». */
  suppressed: boolean;
};

const PAGE = 100;

const TONE_TEXT: Record<ContactTone, string> = {
  failed: "text-failed",
  accent: "text-accent",
  queued: "text-queued",
  scheduled: "text-scheduled",
  published: "text-published",
  draft: "text-draft",
  neutral: "text-fg-muted",
};

// Tableau des écoles (une phrase d'état par ligne) + fiche latérale au clic.
// Filtres et fiche ouverte sont dans l'URL (?q=&statut=&etat=&fiche=).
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
  const [fiche, setFiche] = React.useState<string | null>(initialFilters.fiche);
  const [shown, setShown] = React.useState(PAGE);

  React.useEffect(() => {
    window.history.replaceState(null, "", contactsHref({ q, status: statusFilter, state: stateFilter, fiche }));
  }, [q, statusFilter, stateFilter, fiche]);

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

  const open = fiche ? (rows.find((r) => r.id === fiche) ?? null) : null;
  const close = React.useCallback(() => setFiche(null), []);

  return (
    <div className={cn("p-8 space-y-4 max-w-6xl", open && "xl:pr-[30rem]")}>
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Contacts</h1>
        <span className="text-xs text-fg-muted font-mono">{rows.length} écoles dans Twenty</span>
      </header>

      {truncated ? <Alert tone="warning">Liste tronquée : Twenty contient plus de contacts que le plafond d&apos;affichage.</Alert> : null}
      {rows.length === 0 ? <Alert tone="info">Aucun contact — vérifie la connexion Twenty dans les réglages.</Alert> : null}
      {fiche && !open && rows.length > 0 ? <Alert tone="warning">Fiche introuvable : ce contact n&apos;est plus dans Twenty.</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Rechercher une école par nom ou email"
          placeholder="Nom ou email…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
        <Select
          aria-label="Filtrer par statut Twenty"
          className="w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CompanyStatus | "ALL")}
        >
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
          <option value="PAUSED">Suspendus / ont répondu</option>
          <option value="BOUNCE">Adresse invalide / rejet</option>
        </Select>
        <span className="text-xs text-fg-muted ml-auto font-mono">{visible.length} écoles</span>
      </div>

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-mono uppercase tracking-wider text-fg-muted border-b border-border">
              <th className="font-normal px-4 py-2">École</th>
              <th className="font-normal px-4 py-2">État</th>
              <th className="font-normal px-4 py-2 hidden md:table-cell">Dernier mail</th>
              <th className="w-8">
                <span className="sr-only">Ouvrir</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.slice(0, shown).map((r) => {
              const st = contactStatus(r);
              const active = r.id === fiche;
              return (
                <tr
                  key={r.id}
                  className={cn("cursor-pointer hover:bg-surface-2 transition-colors", active && "bg-surface-2")}
                  onClick={() => setFiche(r.id)}
                >
                  <td className="px-4 py-2.5 min-w-0">
                    <button
                      type="button"
                      className="text-left font-medium hover:text-accent"
                      aria-label={`Ouvrir la fiche de ${r.name}`}
                      aria-expanded={active}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFiche(r.id);
                      }}
                    >
                      {r.name}
                    </button>
                    <div className="text-xs font-mono text-fg-muted truncate max-w-[18rem]">
                      {r.contactEmail?.primaryEmail ?? <span className="italic">sans email</span>}
                    </div>
                  </td>
                  <td className={cn("px-4 py-2.5", TONE_TEXT[st.tone])}>
                    <span aria-hidden className="mr-1.5">
                      {st.icon}
                    </span>
                    {st.text}
                  </td>
                  <td className="px-4 py-2.5 hidden md:table-cell font-mono text-xs text-fg-muted">{lastMailLabel(r) ?? "—"}</td>
                  <td className="pr-3 text-fg-muted">
                    <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {visible.length > shown ? (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => setShown((s) => s + PAGE)}>
            Afficher plus ({visible.length - shown} restants)
          </Button>
        </div>
      ) : null}

      {open ? <ContactPanel key={open.id} row={open} onClose={close} onMetaChanged={onMetaChanged} /> : null}
    </div>
  );
}

function actionsFor(row: ContactRow): ContactAction[] {
  if (row.suppressed) return [];
  if (row.meta?.bounce?.kind === "hard") return ["reactivate"];
  const out: ContactAction[] = [row.meta?.paused ? "resume" : "pause"];
  if (row.status === "PROSPECT") out.push("promote");
  if (row.contactEmail?.primaryEmail) out.push("suppress");
  return out;
}

function ContactPanel({
  row,
  onClose,
  onMetaChanged,
}: {
  row: ContactRow;
  onClose: () => void;
  onMetaChanged: (id: string, meta: CompanyMeta) => void;
}) {
  const { toast } = useFeedback();
  const [greeting, setGreeting] = React.useState<string>(row.meta?.greeting ?? "");
  const [busy, setBusy] = React.useState(false);
  const [timeline, setTimeline] = React.useState<TimelineEvent[] | null>(null);
  const dirty = greeting !== (row.meta?.greeting ?? "");
  const st = contactStatus(row);
  const soft = softBounceNote(row.meta);

  React.useEffect(() => setGreeting(row.meta?.greeting ?? ""), [row.meta?.greeting]);

  // Rechargé quand l'état du contact change (action, router.refresh()).
  React.useEffect(() => {
    let cancelled = false;
    fetch(`/api/mailing/contacts/${encodeURIComponent(row.id)}/timeline`)
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as { events?: TimelineEvent[] };
        if (!cancelled) setTimeline(j.events ?? []);
      })
      .catch(() => {
        if (!cancelled) setTimeline([]);
      });
    return () => {
      cancelled = true;
    };
  }, [row.id, row.meta, row.queued]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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

  return (
    <aside
      aria-label={`Fiche de ${row.name}`}
      className="fixed right-0 top-0 z-40 h-screen w-full max-w-md overflow-y-auto border-l border-border bg-surface shadow-2xl"
    >
      <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-border bg-surface px-5 py-4">
        <div className="min-w-0">
          <h2 className="font-semibold truncate">{row.name}</h2>
          <div className="text-xs font-mono text-fg-muted truncate">{row.contactEmail?.primaryEmail ?? "sans email"}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-surface-2 text-fg-muted hover:text-fg"
          aria-label="Fermer la fiche"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>

      <div className="space-y-5 p-5">
        <section className="space-y-2">
          <p className={cn("text-sm", TONE_TEXT[st.tone])}>
            <span aria-hidden className="mr-1.5">
              {st.icon}
            </span>
            {st.text}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {row.status ? <Badge tone="neutral">{COMPANY_STATUS_LABEL[row.status]}</Badge> : null}
            <Badge tone={row.isAutoHandled ? "accent" : "draft"}>
              <span title={TECH_TERM.handling}>{handlingLabel(row.isAutoHandled)}</span>
            </Badge>
            {soft ? <Badge tone="queued">{soft}</Badge> : null}
          </div>
          {row.twentyUrl ? (
            <a
              href={row.twentyUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
            >
              Ouvrir dans Twenty <ExternalLink size={12} strokeWidth={1.5} aria-hidden />
            </a>
          ) : null}
        </section>

        {row.meta?.lastReply ? (
          <section className="rounded-md border border-border bg-bg p-3 space-y-1">
            <div className="text-xs text-fg-muted">
              Réponse du <span className="font-mono">{formatParis(row.meta.lastReply.at, "dd/LL/yyyy HH:mm")}</span>
            </div>
            {row.meta.lastReply.subject ? <div className="text-sm font-medium">{row.meta.lastReply.subject}</div> : null}
            {row.meta.lastReply.snippet ? (
              <p className="text-sm text-fg-muted whitespace-pre-wrap">{row.meta.lastReply.snippet}</p>
            ) : null}
          </section>
        ) : null}

        <section>
          <Field
            label="Salutation"
            hint={
              row.meta?.greetingEditedByHuman
                ? "Écrite à la main."
                : row.meta?.greeting
                  ? "Générée par l'IA. Tu peux la corriger."
                  : "Vide : elle sera générée avant le premier mail."
            }
          >
            <Input value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder="Bonjour Madame Martin," />
          </Field>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={busy || !dirty || !greeting.trim()} onClick={() => void greetingCall("PUT")}>
              Enregistrer la salutation
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void greetingCall("POST")}
              aria-label={`Régénérer la salutation de ${row.name} via l'IA`}
            >
              <RefreshCw size={14} strokeWidth={1.5} />
              Régénérer (IA)
            </Button>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-mono uppercase tracking-wider text-fg-muted">Historique</h3>
          {timeline === null ? (
            <p className="text-xs text-fg-muted">Chargement…</p>
          ) : timeline.length === 0 ? (
            <p className="text-xs text-fg-muted">Aucun envoi pour ce contact.</p>
          ) : (
            <ul className="space-y-2">
              {timeline.map((ev, i) => (
                <li key={i} className="text-xs">
                  <span className="font-mono text-fg-muted mr-2">{formatParis(new Date(ev.at), "dd/LL/yy HH:mm")}</span>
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
                  {ev.detail ? <div className="text-fg-muted truncate">{ev.detail}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-t border-border pt-4 space-y-2">
          {row.suppressed ? (
            <p className="text-xs text-fg-muted">
              Cette adresse est dans{" "}
              <a href="/mailing/exclusions" className="text-accent hover:underline">
                « Ne plus contacter »
              </a>{" "}
              : aucun mail ne peut lui être envoyé.
            </p>
          ) : null}
          <ContactActionButtons companyId={row.id} actions={actionsFor(row)} />
        </section>
      </div>
    </aside>
  );
}
