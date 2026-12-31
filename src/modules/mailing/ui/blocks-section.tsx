"use client";

import * as React from "react";
import { Alert, Badge, Button, Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import type { MailBlock } from "@/modules/mailing/domain/mail-blocks";

// Blocs réutilisables ({{BLOCK:nom}}), affichés sous l'éditeur de séquence.
export function BlocksSection({ blocks, onChanged }: { blocks: MailBlock[]; onChanged: (b: MailBlock[]) => void }) {
  const { confirm, toast } = useFeedback();
  const [name, setName] = React.useState("");
  const [content, setContent] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  async function refresh() {
    const r = await fetch("/api/mailing/blocks");
    if (r.ok) {
      const j = (await r.json()) as { blocks: MailBlock[] };
      onChanged(j.blocks);
    }
  }

  async function create() {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/mailing/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, kind: "custom", content }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setName("");
      setContent("");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const ok = await confirm({
      title: "Supprimer ce bloc ?",
      message: "Les templates qui le référencent ne pourront plus être rendus tant qu'ils ne sont pas corrigés.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/mailing/blocks/${id}`, { method: "DELETE" });
    if (!r.ok) {
      toast({ tone: "error", text: `Suppression impossible (HTTP ${r.status})` });
      return;
    }
    toast({ tone: "success", text: "Bloc supprimé" });
    await refresh();
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-muted">
        Un bloc (signature texte, mentions, présentation…) s&apos;insère dans un mail avec {"{{BLOCK:nom}}"} ou s&apos;ajoute à la fin.
      </p>
      {err ? <Alert tone="danger">{err}</Alert> : null}
      <div className="space-y-2">
        {blocks.map((b) => (
          <div key={b._id} className="flex items-start gap-3 border border-border rounded-md p-3">
            <div className="flex-1 min-w-0">
              <div className="text-sm font-mono">
                {b.name} <Badge tone="neutral">{b.kind}</Badge>
              </div>
              <pre className="text-xs text-fg-muted whitespace-pre-wrap mt-1">{b.content}</pre>
            </div>
            <Button size="sm" variant="ghost" onClick={() => remove(b._id)} aria-label={`Supprimer le bloc ${b.name}`}>
              Supprimer
            </Button>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-border">
        <Field label="Nom du bloc" className="md:col-span-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="signature" />
        </Field>
        <Field label="Contenu" className="md:col-span-2">
          <Textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
      </div>
      <div>
        <Button variant="primary" onClick={create} disabled={busy || !name.trim() || !content.trim()}>
          + Créer un bloc
        </Button>
      </div>
    </div>
  );
}
