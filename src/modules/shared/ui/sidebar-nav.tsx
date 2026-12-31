"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./cn";

export interface SidebarItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Actif seulement sur le chemin exact (ex. le dashboard « /mailing »). */
  exact?: boolean;
  badge?: number;
  badgeTone?: "accent" | "failed";
  /** Lu par les lecteurs d'écran / agents à la place du nombre seul. */
  badgeLabel?: string;
}

function isActive(pathname: string, item: SidebarItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SidebarNav({ items }: { items: SidebarItem[] }) {
  const pathname = usePathname();
  return (
    <div className="space-y-0.5">
      {items.map((it) => {
        const active = isActive(pathname, it);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors",
              active ? "bg-surface-2 text-fg font-medium" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <span className={cn("shrink-0", active && "text-accent")}>{it.icon}</span>
            <span className="flex-1 truncate">{it.label}</span>
            {it.badge ? (
              <span
                aria-label={it.badgeLabel ? `${it.badge} ${it.badgeLabel}` : undefined}
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center font-mono text-[10px] leading-5",
                  it.badgeTone === "failed" ? "bg-failed/20 text-failed" : "bg-accent/20 text-accent",
                )}
              >
                {it.badge > 99 ? "99+" : it.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
