"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Déconnexion"
      title="Déconnexion"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.replace("/login");
      }}
      className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
    >
      <LogOut size={16} strokeWidth={1.5} />
      <span className="hidden md:inline">Déconnexion</span>
    </button>
  );
}
