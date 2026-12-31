"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Dialog, Input } from "@/modules/shared/ui/primitives";

interface Hit {
  id: string;
  name: string;
  contactEmail: { primaryEmail: string | null } | null;
}

const MAX_HITS = 8;

// Recherche globale d'une école (Ctrl+K / ⌘K, ou le bouton de la sidebar) :
// ouvre directement sa fiche dans Contacts (?fiche=). La liste Twenty est
// chargée à la première ouverture puis gardée en mémoire.
export function SchoolSearch() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [all, setAll] = React.useState<Hit[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [active, setActive] = React.useState(0);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    if (!open || all !== null) return;
    fetch("/api/mailing/contacts?limit=1000")
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as { contacts?: Hit[]; error?: string };
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        setAll(j.contacts ?? []);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, all]);

  const hits = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!all || !needle) return [];
    return all
      .filter((c) => c.name.toLowerCase().includes(needle) || (c.contactEmail?.primaryEmail ?? "").toLowerCase().includes(needle))
      .slice(0, MAX_HITS);
  }, [all, q]);

  React.useEffect(() => setActive(0), [q]);

  function go(h: Hit) {
    setOpen(false);
    setQ("");
    router.push(`/mailing/contacts?fiche=${encodeURIComponent(h.id)}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs text-fg-muted hover:text-fg"
        aria-label="Rechercher une école (Ctrl+K)"
        title="Rechercher une école (Ctrl+K)"
      >
        <Search size={14} strokeWidth={1.5} aria-hidden />
        <span className="hidden md:inline flex-1 text-left">Rechercher une école</span>
        <kbd className="hidden md:inline font-mono text-[10px]">Ctrl K</kbd>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Rechercher une école">
        <div className="space-y-3">
          <Input
            autoFocus
            type="search"
            aria-label="Nom ou email de l'école"
            placeholder="Nom ou email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && hits[active]) {
                e.preventDefault();
                go(hits[active]);
              }
            }}
          />
          {error ? <p className="text-xs text-failed" role="alert">{error}</p> : null}
          {all === null && !error ? <p className="text-xs text-fg-muted">Chargement des écoles…</p> : null}
          {all && q.trim() && hits.length === 0 ? <p className="text-xs text-fg-muted">Aucune école ne correspond.</p> : null}
          {hits.length > 0 ? (
            <ul className="divide-y divide-border rounded-md border border-border" role="listbox" aria-label="Écoles trouvées">
              {hits.map((h, i) => (
                <li key={h.id} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onClick={() => go(h)}
                    onMouseEnter={() => setActive(i)}
                    className={i === active ? "w-full px-3 py-2 text-left bg-surface-2" : "w-full px-3 py-2 text-left"}
                  >
                    <div className="text-sm">{h.name}</div>
                    <div className="text-xs font-mono text-fg-muted">{h.contactEmail?.primaryEmail ?? "sans email"}</div>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[11px] text-fg-muted">↑ ↓ pour choisir, Entrée pour ouvrir la fiche, Échap pour fermer.</p>
        </div>
      </Dialog>
    </>
  );
}
