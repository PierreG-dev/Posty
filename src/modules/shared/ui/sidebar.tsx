import { SidebarNav, type SidebarItem } from "./sidebar-nav";
import { LogoutButton } from "./logout-button";

export type { SidebarItem } from "./sidebar-nav";

// Sidebar générique : les entrées (et leurs compteurs) sont fournies par
// l'appelant (layout), shared/ ne connaissant pas le métier.
export function Sidebar({ items }: { items: SidebarItem[] }) {
  return (
    <aside className="w-60 shrink-0 border-r border-border bg-surface flex flex-col sticky top-0 h-screen">
      <div className="px-5 py-6 border-b border-border">
        <span className="font-mono text-sm text-fg-muted">posty</span>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarNav items={items} />
      </nav>
      <div className="border-t border-border p-3">
        <LogoutButton />
      </div>
    </aside>
  );
}
