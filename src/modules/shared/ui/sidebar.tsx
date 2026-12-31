import * as React from "react";
import { SidebarNav, type SidebarItem } from "./sidebar-nav";
import { LogoutButton } from "./logout-button";
import { cn } from "./cn";

export type { SidebarItem } from "./sidebar-nav";

export interface SidebarStatus {
  label: string;
  tone: "accent" | "failed";
  /** Explication complète (infobulle + nom accessible). */
  description: string;
  href?: string;
}

// Sidebar générique : les entrées (et leurs compteurs) et la pastille d'état
// sont fournies par l'appelant (layout), shared/ ne connaissant pas le métier.
// Sous 768 px, la sidebar se replie en colonne d'icônes (libellés masqués,
// gardés comme nom accessible et infobulle).
export function Sidebar({
  items,
  status,
  top,
}: {
  items: SidebarItem[];
  status?: SidebarStatus | null;
  /** Contenu sous l'en-tête (ex. recherche globale), fourni par l'appelant. */
  top?: React.ReactNode;
}) {
  return (
    <aside className="w-14 md:w-60 shrink-0 border-r border-border bg-surface flex flex-col sticky top-0 h-screen">
      <div className="px-3 md:px-5 py-5 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-2">
        <span className="font-mono text-sm text-fg-muted hidden md:inline">posty</span>
        {status ? (
          <a
            href={status.href ?? "#"}
            title={status.description}
            aria-label={`${status.label} : ${status.description}`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider",
              status.tone === "failed"
                ? "bg-failed/15 text-failed border-failed/30"
                : "bg-accent/15 text-accent border-accent/30",
            )}
          >
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", status.tone === "failed" ? "bg-failed" : "bg-accent")} />
            <span className="hidden md:inline">{status.label}</span>
          </a>
        ) : null}
      </div>
      {top ? <div className="px-2 md:px-3 pt-3">{top}</div> : null}
      <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-2 md:px-3 py-4">
        <SidebarNav items={items} />
      </nav>
      <div className="border-t border-border p-2 md:p-3">
        <LogoutButton />
      </div>
    </aside>
  );
}
