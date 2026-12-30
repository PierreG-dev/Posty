"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { OctagonPause, Play, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";

// Arrêt d'urgence et dryRun directement depuis le dashboard : en cas de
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
      await put({ paused: false }, "Envois réactivés : la file partira au prochain créneau.");
      return;
    }
    const ok = await confirm({
      title: "Arrêt d'urgence ?",
      message: "Plus aucun mail ne part (séquence et campagnes) jusqu'à réactivation. La file est conservée.",
      confirmLabel: "Tout arrêter",
      danger: true,
    });
    if (ok) await put({ paused: true }, "Envois suspendus.");
  }

  async function toggleDryRun() {
    if (!dryRun) {
      await put({ dryRun: true }, "dryRun activé : plus rien ne part réellement.");
      return;
    }
    const ok = await confirm({
      title: "Désactiver dryRun ?",
      message:
        "Les prochains créneaux enverront de VRAIS mails aux prospects et patcheront Twenty. Vérifie le rendu avec « Test d'envoi » avant.",
      confirmLabel: "Envoyer pour de vrai",
      danger: true,
    });
    if (ok) await put({ dryRun: false }, "dryRun désactivé : les envois sont réels.");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant={dryRun ? "secondary" : "ghost"} disabled={busy} onClick={() => void toggleDryRun()}>
        {dryRun ? <ShieldCheck size={14} strokeWidth={1.5} /> : <ShieldOff size={14} strokeWidth={1.5} />}
        {dryRun ? "dryRun actif" : "Envois réels"}
      </Button>
      <Button size="sm" variant={paused ? "primary" : "danger"} disabled={busy} onClick={() => void togglePaused()}>
        {paused ? <Play size={14} strokeWidth={1.5} /> : <OctagonPause size={14} strokeWidth={1.5} />}
        {paused ? "Reprendre les envois" : "Arrêt d'urgence"}
      </Button>
    </div>
  );
}
