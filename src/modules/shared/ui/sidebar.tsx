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
export function Sidebar({ items, status }: { items: SidebarItem[]; status?: SidebarStatus | null }) {
  return (
    <aside className="w-60 shrink-0 border-r border-border bg-surface flex flex-col sticky top-0 h-screen">
      <div className="px-5 py-5 border-b border-border flex items-center justify-between gap-2">
        <span className="font-mono text-sm text-fg-muted">posty</span>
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
            {status.label}
          </a>
        ) : null}
      </div>
      <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarNav items={items} />
      </nav>
      <div className="border-t border-border p-3">
        <LogoutButton />
      </div>
    </aside>
  );
}
