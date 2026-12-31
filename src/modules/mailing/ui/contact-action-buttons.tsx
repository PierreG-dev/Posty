"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";

export type ContactAction = "resume" | "promote" | "pause" | "reactivate" | "suppress";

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
    success: "Séquence reprise : le prochain mail sera programmé demain matin (6:00).",
  },
  promote: {
    label: "Passer en client",
    variant: "primary",
    success: "Passé en client dans Twenty.",
    confirm: {
      title: "Passer ce contact en client ?",
      message: "Son statut Twenty devient CLIENT : il ne reçoit plus la séquence automatique, mais reste joignable par campagne.",
      label: "Passer en client",
    },
  },
  pause: {
    label: "Suspendre",
    variant: "ghost",
    success: "Contact suspendu : il ne reçoit plus aucun mail automatique.",
    confirm: {
      title: "Suspendre ce contact ?",
      message: "Les mails programmés pour ce contact sont annulés et il ne recevra plus la séquence jusqu'à la reprise.",
      label: "Suspendre",
      danger: true,
    },
  },
  suppress: {
    label: "Ne plus contacter",
    variant: "danger",
    success: "Ajouté à « Ne plus contacter » : plus aucun mail ne partira vers cette adresse.",
    confirm: {
      title: "Ne plus jamais contacter cette école ?",
      message:
        "Son adresse est ajoutée à la liste « Ne plus contacter » : les mails programmés sont annulés et plus rien ne partira (séquence et campagnes). Réversible depuis Configuration → Ne plus contacter.",
      label: "Ne plus contacter",
      danger: true,
    },
  },
  reactivate: {
    label: "Réactiver",
    variant: "secondary",
    success: "Contact réactivé : il repasse en suivi automatique.",
    confirm: {
      title: "Réactiver ce contact ?",
      message:
        "L'adresse n'est plus marquée invalide et le contact repasse en suivi automatique (isAutoHandled=true dans Twenty) : il recevra de nouveau la séquence. Vérifie d'abord que son adresse a été corrigée.",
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
