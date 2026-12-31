"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { OctagonPause, Play, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";

// Suspension des envois et mode simulation directement depuis l'accueil : en cas de
// problème, on ne doit pas avoir à chercher dans les réglages.
export function ControlToggles({ paused, dryRun }: { paused: boolean; dryRun: boolean }) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = React.useState(false);

  async function put(patch: { paused?: boolean; dryRun?: boolean }, okText: string) {
    setBusy(true);
    try {
      const r = await fetch("/api/mailing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      toast({ tone: "success", text: okText });
      router.refresh();
    } catch (e) {
      toast({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function togglePaused() {
    if (paused) {
      await put({ paused: false }, "Envois repris : les mails programmés partiront à la prochaine heure d'envoi.");
      return;
    }
    const ok = await confirm({
      title: "Suspendre tous les envois ?",
      message: "Plus aucun mail ne part (séquence et campagnes) jusqu'à la reprise. Les mails programmés sont conservés.",
      confirmLabel: "Suspendre les envois",
      danger: true,
    });
    if (ok) await put({ paused: true }, "Envois suspendus.");
  }

  async function toggleDryRun() {
    if (!dryRun) {
      await put({ dryRun: true }, "Mode simulation activé : plus aucun mail réel ne part.");
      return;
    }
    const ok = await confirm({
      title: "Quitter le mode simulation ?",
      message:
        "Les prochaines heures d'envoi enverront de VRAIS mails aux écoles et mettront Twenty à jour. Vérifie le rendu avec « Tester un mail » avant.",
      confirmLabel: "Envoyer pour de vrai",
      danger: true,
    });
    if (ok) await put({ dryRun: false }, "Mode simulation désactivé : les envois sont réels.");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={dryRun ? "secondary" : "ghost"}
        disabled={busy}
        onClick={() => void toggleDryRun()}
        title={dryRun ? "Mode simulation actif (dryRun) : cliquer pour passer aux envois réels" : "Envois réels : cliquer pour passer en mode simulation (dryRun)"}
      >
        {dryRun ? <ShieldCheck size={14} strokeWidth={1.5} /> : <ShieldOff size={14} strokeWidth={1.5} />}
        {dryRun ? "Mode simulation" : "Envois réels"}
      </Button>
      <Button size="sm" variant={paused ? "primary" : "danger"} disabled={busy} onClick={() => void togglePaused()}>
        {paused ? <Play size={14} strokeWidth={1.5} /> : <OctagonPause size={14} strokeWidth={1.5} />}
        {paused ? "Reprendre les envois" : "Suspendre les envois"}
      </Button>
    </div>
  );
}
