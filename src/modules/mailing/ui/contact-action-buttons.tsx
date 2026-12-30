"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";

export type ContactAction = "resume" | "promote" | "pause" | "reactivate";

interface ActionSpec {
  label: string;
  variant: "primary" | "secondary" | "ghost" | "danger";
  success: string;
  confirm?: { title: string; message: string; label: string; danger?: boolean };
}

const SPECS: Record<ContactAction, ActionSpec> = {
  resume: {
    label: "Reprendre la séquence",
    variant: "secondary",
    success: "Séquence reprise : le contact sera ré-enfilé au prochain job d'éligibilité (6:00).",
  },
  promote: {
    label: "Passer en CLIENT",
    variant: "primary",
    success: "Passé en CLIENT dans Twenty.",
    confirm: {
      title: "Passer en CLIENT dans Twenty ?",
      message: "Le statut Twenty devient CLIENT : le contact sort de la séquence automatique mais reste ciblable en campagne.",
      label: "Passer en CLIENT",
    },
  },
  pause: {
    label: "Mettre en pause",
    variant: "ghost",
    success: "Contact en pause : plus aucun envoi automatique.",
    confirm: {
      title: "Mettre ce contact en pause ?",
      message: "Les envois en attente pour ce contact sont annulés et il ne recevra plus la séquence jusqu'à reprise.",
      label: "Mettre en pause",
      danger: true,
    },
  },
  reactivate: {
    label: "Réactiver",
    variant: "secondary",
    success: "Bounce effacé, isAutoHandled remis à true dans Twenty.",
    confirm: {
      title: "Réactiver ce contact ?",
      message:
        "Le hard bounce est effacé et isAutoHandled repasse à true dans Twenty : le contact redevient éligible à la séquence. Vérifie d'abord que son adresse a été corrigée.",
      label: "Réactiver",
    },
  },
};

export function ContactActionButtons({ companyId, actions }: { companyId: string; actions: ContactAction[] }) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = React.useState<ContactAction | null>(null);

  async function run(action: ContactAction) {
    const spec = SPECS[action];
    if (spec.confirm) {
      const ok = await confirm({
        title: spec.confirm.title,
        message: spec.confirm.message,
        confirmLabel: spec.confirm.label,
        danger: spec.confirm.danger,
      });
      if (!ok) return;
    }
    setBusy(action);
    try {
      const r = await fetch(`/api/mailing/inbox/${encodeURIComponent(companyId)}/${action}`, { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      toast({ tone: "success", text: spec.success });
      router.refresh();
    } catch (err) {
      toast({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {actions.map((a) => (
        <Button key={a} size="sm" variant={SPECS[a].variant} disabled={busy !== null} onClick={() => void run(a)}>
          {busy === a ? "…" : SPECS[a].label}
        </Button>
      ))}
    </div>
  );
}
