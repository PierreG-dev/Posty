"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, Input } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { formatParis } from "@/modules/shared/luxon";
import { normalizeSuppression } from "@/modules/mailing/domain/suppression";

export interface SuppressionRow {
  _id: string;
  kind: "email" | "domain" | "company";
  value: string;
  reason: string;
  /** Nombre d'écoles bloquées par cette entrée, quelle que soit leur adresse. */
  schools: number;
  /** Nom affiché pour une entrée « école » (sinon l'identifiant). */
  schoolName?: string | null;
  createdAt: string; // ISO
}

// Liste « Ne plus contacter » : ajout (adresse ou domaine), recherche, retrait.
export function SuppressionsEditor({ initial }: { initial: SuppressionRow[] }) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [value, setValue] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const norm = value.trim() ? normalizeSuppression(value) : null;
  const invalid = value.trim().length > 0 && !norm;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!norm) return;
    setBusy(true);
    try {
      const r = await fetch("/api/mailing/suppressions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, reason }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      toast({ tone: "success", text: `${norm.value} ajouté : plus aucun mail ne partira vers ${norm.kind === "domain" ? "ce domaine" : "cette adresse"}.` });
      setValue("");
      setReason("");
      router.refresh();
    } catch (err) {
      toast({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: SuppressionRow) {
    const ok = await confirm({
      title: `Retirer ${s.value} de la liste ?`,
      message:
        s.kind === "domain"
          ? "Les écoles de ce domaine redeviennent joignables : la séquence pourra reprendre à la prochaine vérification (6:00)."
          : "Cette adresse redevient joignable : la séquence pourra reprendre à la prochaine vérification (6:00).",
      confirmLabel: "Retirer de la liste",
      danger: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/mailing/suppressions/${s._id}`, { method: "DELETE" });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) {
      toast({ tone: "error", text: j.error ?? `HTTP ${r.status}` });
      return;
    }
    toast({ tone: "success", text: `${s.value} retiré de la liste.` });
    router.refresh();
  }

  const needle = q.trim().toLowerCase();
  const rows = needle ? initial.filter((s) => s.value.includes(needle) || s.reason.toLowerCase().includes(needle)) : initial;

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form onSubmit={(e) => void add(e)} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <Field
            label="Adresse ou domaine"
            hint={norm ? (norm.kind === "domain" ? `Tout le domaine ${norm.value}` : `L'adresse ${norm.value}`) : "contact@ecole.fr ou @ecole.fr"}
            error={invalid ? "Ni une adresse, ni un domaine" : null}
          >
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="contact@ecole.fr" />
          </Field>
          <Field label="Motif (facultatif)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="A demandé à ne plus être contacté" />
          </Field>
          <Button type="submit" variant="primary" disabled={busy || !norm}>
            Ajouter à la liste
          </Button>
        </form>
      </Card>

      <div className="flex items-center gap-3">
        <Input
          type="search"
          aria-label="Rechercher dans la liste Ne plus contacter"
          placeholder="Rechercher…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
        <span className="ml-auto text-xs font-mono text-fg-muted">
          {rows.length} entrée{rows.length > 1 ? "s" : ""}
        </span>
      </div>

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-fg-muted">
          {initial.length === 0 ? "La liste est vide. Personne n'a demandé à ne plus être contacté." : "Aucune entrée ne correspond."}
        </Card>
      ) : (
        <Card className="divide-y divide-border">
          {rows.map((s) => (
            <div key={s._id} className="px-4 py-3 flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-sm truncate">{s.kind === "company" ? (s.schoolName ?? s.value) : s.value}</div>
                <div className="text-xs text-fg-muted truncate">
                  {s.kind === "domain" ? "Domaine entier" : s.kind === "company" ? "École (sans adresse valide)" : "Adresse"}
                  {s.schools > 0 && s.kind !== "company" ? ` · ${s.schools} école${s.schools > 1 ? "s" : ""}` : ""} · ajouté le{" "}
                  {formatParis(new Date(s.createdAt), "dd/LL/yyyy")}
                  {s.reason ? ` · ${s.reason}` : ""}
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => void remove(s)} aria-label={`Retirer ${s.value} de la liste`}>
                Retirer
              </Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
