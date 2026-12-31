"use client";

import * as React from "react";
import { AlertTriangle, CircleX, Send } from "lucide-react";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import {
  composeMessage,
  htmlToText,
  lintSignature,
  type SignatureCfg,
} from "@/modules/mailing/domain/signature";

// Éditeur de signature HTML. L'aperçu est rendu dans une iframe `sandbox`
// (aucun script, aucun accès à l'app) avec le MÊME HTML que celui qui part
// en SMTP (composeMessage). Le bouton de test envoie un vrai mail : c'est la
// seule vérification qui compte (chaque client mail a ses manies).

const PREVIEW_BODY = "Bonjour l'équipe d'Acme,\n\nCorps du mail de prospection (texte brut).\n\nBonne journée,";

interface Props {
  value: SignatureCfg;
  onChange: (next: SignatureCfg) => void;
  defaultTestTo: string;
}

export function SignatureEditor({ value, onChange, defaultTestTo }: Props) {
  const [testTo, setTestTo] = React.useState(defaultTestTo);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<null | { ok: boolean; text: string }>(null);

  const issues = React.useMemo(() => lintSignature(value.html), [value.html]);
  const errors = issues.filter((i) => i.level === "error");
  const preview = React.useMemo(
    () => composeMessage(PREVIEW_BODY, { ...value, enabled: true }),
    [value],
  );
  const derivedText = React.useMemo(() => htmlToText(value.html), [value.html]);

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await fetch("/api/mailing/signature/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testTo.trim(), signature: value }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; to?: string };
      setTestResult(
        j.ok
          ? { ok: true, text: `Mail de test envoyé à ${j.to}. Vérifie le rendu (et le dossier spam).` }
          : { ok: false, text: j.error ?? `HTTP ${r.status}` },
      );
    } catch (e) {
      setTestResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Signature HTML</h2>
        {value.enabled && value.html.trim() ? (
          <Badge tone="published">active</Badge>
        ) : (
          <Badge tone="draft">inactive</Badge>
        )}
      </div>
      <p className="text-xs text-fg-muted">
        Ajoutée au moment de l&apos;envoi, y compris aux mails déjà programmés. Avec une signature active, chaque mail part
        en <span className="font-mono">multipart/alternative</span> : une version texte (corps + signature texte)
        et une version HTML. Sans signature, les mails restent en texte brut.
      </p>

      <Checkbox
        checked={value.enabled}
        onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        label="Ajouter la signature à tous les envois (séquence et campagnes)"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-4 min-w-0">
          <Field
            label="HTML"
            hint="Styles inline, mise en page en <table>, images en https:// absolu avec width et alt."
          >
            <Textarea
              rows={14}
              spellCheck={false}
              value={value.html}
              onChange={(e) => onChange({ ...value, html: e.target.value })}
              placeholder={'<table cellpadding="0" cellspacing="0"><tr><td>…</td></tr></table>'}
              className="font-mono text-xs"
            />
          </Field>
          <Field
            label="Version texte (facultatif)"
            hint="Vide = dérivée automatiquement du HTML (aperçu en placeholder)."
          >
            <Textarea
              rows={4}
              value={value.text}
              onChange={(e) => onChange({ ...value, text: e.target.value })}
              placeholder={derivedText || "—"}
              className="font-mono text-xs"
            />
          </Field>
        </div>

        <div className="space-y-2 min-w-0">
          <div className="text-xs font-mono uppercase tracking-wider text-fg-muted">Aperçu HTML</div>
          {/* sandbox sans permission : pas de script, pas de navigation. */}
          <iframe
            title="Aperçu de la signature"
            sandbox=""
            srcDoc={preview.html ?? ""}
            className="w-full h-80 rounded-md border border-border bg-fg"
          />
          <div className="text-xs font-mono uppercase tracking-wider text-fg-muted pt-2">Version texte envoyée</div>
          <pre className="text-xs whitespace-pre-wrap font-mono text-fg-muted max-h-40 overflow-y-auto border border-border rounded p-2 bg-surface">
            {preview.text}
          </pre>
        </div>
      </div>

      {issues.length > 0 ? (
        <ul className="space-y-1.5">
          {issues.map((i, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs">
              {i.level === "error" ? (
                <CircleX size={14} strokeWidth={1.5} className="text-failed shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle size={14} strokeWidth={1.5} className="text-queued shrink-0 mt-0.5" />
              )}
              <span className={i.level === "error" ? "text-failed" : "text-fg-muted"}>{i.message}</span>
            </li>
          ))}
        </ul>
      ) : value.html.trim() ? (
        <p className="text-xs text-published">Aucun problème de compatibilité détecté.</p>
      ) : null}

      {value.enabled && errors.length > 0 ? (
        <Alert tone="warning">
          La signature est active mais contient {errors.length} problème{errors.length > 1 ? "s" : ""} bloquant
          {errors.length > 1 ? "s" : ""} : elle risque de s&apos;afficher mal chez les destinataires.
        </Alert>
      ) : null}

      <div className="border-t border-border pt-4 flex flex-wrap items-end gap-3">
        <Field label="Envoyer un mail de test à" className="flex-1 min-w-[220px]">
          <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="moi@exemple.fr" />
        </Field>
        <Button onClick={() => void sendTest()} disabled={testing || !testTo.trim() || !value.html.trim()}>
          <Send size={14} strokeWidth={1.5} />
          {testing ? "Envoi…" : "Envoyer le test"}
        </Button>
      </div>
      <p className="text-[11px] text-fg-muted">
        Utilise la signature affichée ci-dessus, même non enregistrée. Part réellement, même en dryRun ; n&apos;entre
        ni dans le quota ni dans le journal.
      </p>
      {testResult ? <Alert tone={testResult.ok ? "success" : "danger"}>{testResult.text}</Alert> : null}
    </Card>
  );
}
