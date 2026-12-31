import * as React from "react";
import {
  Ban,
  BookMarked,
  FileText,
  FlaskConical,
  Inbox,
  Megaphone,
  Send,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import type { SidebarItem, SidebarStatus } from "@/modules/shared/ui/sidebar";
import { MODE_LABEL } from "@/modules/mailing/domain/labels";

export interface NavCounts {
  repliesToHandle: number;
  failed: number;
}

// React importé explicitement : ce module est aussi chargé par vitest (JSX classique).
const ICON = { size: 16, strokeWidth: 1.5 } as const;

// Trois sections : le quotidien d'abord, la configuration (rare) en bas.
export function mailingNavItems(counts: NavCounts): SidebarItem[] {
  return [
    { group: "Au quotidien", href: "/mailing", label: "Aujourd'hui", icon: <Sun {...ICON} />, exact: true },
    {
      group: "Au quotidien",
      href: "/mailing/inbox",
      label: "Réponses",
      icon: <Inbox {...ICON} />,
      badge: counts.repliesToHandle,
      badgeTone: "accent",
      badgeLabel: "réponses à traiter",
    },
    { group: "Au quotidien", href: "/mailing/contacts", label: "Contacts", icon: <Users {...ICON} /> },
    {
      group: "Envois",
      href: "/mailing/envois",
      label: "Envois",
      icon: <Send {...ICON} />,
      badge: counts.failed,
      badgeTone: "failed",
      badgeLabel: "envois en échec",
    },
    { group: "Envois", href: "/mailing/campaigns", label: "Campagnes", icon: <Megaphone {...ICON} /> },
    { group: "Configuration", href: "/mailing/sequence", label: "Séquence", icon: <FileText {...ICON} /> },
    { group: "Configuration", href: "/mailing/test", label: "Tester un mail", icon: <FlaskConical {...ICON} /> },
    { group: "Configuration", href: "/mailing/exclusions", label: "Ne plus contacter", icon: <Ban {...ICON} /> },
    { group: "Configuration", href: "/mailing/settings", label: "Réglages", icon: <Settings {...ICON} /> },
    { group: "Configuration", href: "/mailing/guide", label: "Guide", icon: <BookMarked {...ICON} /> },
  ];
}

/** Pastille d'état en haut de la sidebar, visible sur toutes les pages. */
export function mailingStatus(mode: { paused: boolean; dryRun: boolean }): SidebarStatus | null {
  if (mode.paused) return { label: "Suspendu", tone: "failed", description: MODE_LABEL.pausedHint, href: "/mailing" };
  if (mode.dryRun) return { label: "Simulation", tone: "accent", description: MODE_LABEL.dryRunHint, href: "/mailing" };
  return null;
}
