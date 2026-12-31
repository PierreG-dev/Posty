import {
  BookMarked,
  BookOpenText,
  FileText,
  FlaskConical,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Settings,
  Users,
} from "lucide-react";
import type { SidebarItem } from "@/modules/shared/ui/sidebar";

export interface NavCounts {
  repliesToHandle: number;
  failed: number;
}

const ICON = { size: 16, strokeWidth: 1.5 } as const;

// Ordre = fréquence d'usage : ce qui demande une action d'abord.
export function mailingNavItems(counts: NavCounts): SidebarItem[] {
  return [
    { href: "/mailing", label: "Dashboard", icon: <LayoutDashboard {...ICON} />, exact: true },
    { href: "/mailing/inbox", label: "Boîte", icon: <Inbox {...ICON} />, badge: counts.repliesToHandle, badgeTone: "accent", badgeLabel: "réponses à traiter" },
    { href: "/mailing/queue", label: "File", icon: <ListChecks {...ICON} />, badge: counts.failed, badgeTone: "failed", badgeLabel: "envois en échec" },
    { href: "/mailing/log", label: "Journal", icon: <BookOpenText {...ICON} /> },
    { href: "/mailing/contacts", label: "Contacts", icon: <Users {...ICON} /> },
    { href: "/mailing/campaigns", label: "Campagnes", icon: <Megaphone {...ICON} /> },
    { href: "/mailing/sequence", label: "Séquence", icon: <FileText {...ICON} /> },
    { href: "/mailing/test", label: "Test d'envoi", icon: <FlaskConical {...ICON} /> },
    { href: "/mailing/settings", label: "Réglages", icon: <Settings {...ICON} /> },
    { href: "/mailing/guide", label: "Guide", icon: <BookMarked {...ICON} /> },
  ];
}
