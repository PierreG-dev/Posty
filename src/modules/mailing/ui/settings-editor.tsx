"use client";

import * as React from "react";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import type { MailSettingsForUi, SecretSource } from "@/modules/mailing/repositories/mail-settings-repo";
import { SignatureEditor } from "./signature-editor";
import { PushoverSettings } from "@/modules/shared/ui/pushover-settings";
import type { PushoverStatus } from "@/modules/shared/settings/repo";

interface Props {
  initialSettings: MailSettingsForUi;
  twentyConfigured: boolean;
  pushover: PushoverStatus;
}

// B8 — les mots de passe ne sont jamais renvoyés au navigateur. Champ vide =
// « inchangé » côté serveur ; le placeholder dit d'où vient la valeur.
function passPlaceholder(src: SecretSource): string {
  if (src === "db") return "•••••••• enregistré — laisser vide pour conserver";
  if (src === "env") return "défini dans .env — saisir pour surcharger";
  return "non défini";
}

function envPlaceholder(v: string | number | undefined): string | undefined {
  return v === undefined || v === "" ? undefined : `.env : ${v}`;
}

export function SettingsEditor({ initialSettings, twentyConfigured, pushover }: Props) {
  const [s, setS] = React.useState<MailSettingsForUi>(initialSettings);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [ping, setPing] = React.useState<null | { ok: boolean; error?: string }>(null);
  const [conn, setConn] = React.useState<Record<"smtp" | "imap", ConnState>>({ smtp: { busy: false }, imap: { busy: false } });

  async function save() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/api/mailing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smtp: s.smtp,
          imap: s.imap,
          twenty: s.twenty,
          greeting: s.greeting,
          signature: s.signature,
          bccLogs: s.bccLogs,
          paused: s.paused,
          dryRun: s.dryRun,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      const j = (await res.json()) as { settings: MailSettingsForUi };
      setS(j.settings);
      setMsg("Enregistré");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function testConnection(kind: "smtp" | "imap") {
    setConn((c) => ({ ...c, [kind]: { busy: true } }));
    const r = await fetch(`/api/mailing/connection/${kind}`, { method: "POST" });
    const j = (await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }))) as
      | { ok: true; detail: string }
      | { ok: false; error: string };
    setConn((c) => ({ ...c, [kind]: { busy: false, result: j } }));
  }

  async function testTwenty() {
    setPing(null);
    const r = await fetch("/api/mailing/twenty/ping", { method: "POST" });
    const j = (await r.json()) as { ok: boolean; error?: string };
    setPing(j);
  }

  return (
    <div className="p-8 space-y-6 max-w-4xl">
      <header>
        <h1 className="text-xl font-semibold">Réglages</h1>
      </header>

      {msg ? <Alert tone="success">{msg}</Alert> : null}
      {err ? <Alert tone="danger">{err}</Alert> : null}

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Mode d&apos;envoi</h2>
        </div>
        <div className="flex items-center gap-6">
          <Checkbox
            checked={s.paused}
            onChange={(e) => setS({ ...s, paused: e.target.checked })}
            label={<span>Suspendre les envois <span className="text-fg-muted">(plus aucun mail ne part)</span></span>}
          />
          <Checkbox
            checked={s.dryRun}
            onChange={(e) => setS({ ...s, dryRun: e.target.checked })}
            label={<span>Mode simulation <span className="text-fg-muted">(aucun mail réel ne part, Twenty n&apos;est pas modifié)</span></span>}
          />
        </div>
      </Card>

      <PushoverSettings initial={pushover} />

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Twenty CRM</h2>
          <div className="flex items-center gap-2">
            {twentyConfigured ? <Badge tone="published">env configuré</Badge> : <Badge tone="failed">env manquant</Badge>}
            <Button size="sm" onClick={testTwenty} disabled={!twentyConfigured}>
              Tester la connexion
            </Button>
          </div>
        </div>
        <p className="text-xs text-fg-muted">
          Le token vit dans <code className="font-mono">TWENTY_API_KEY</code> (env), envoyé en header{" "}
          <code className="font-mono">Authorization: Bearer</code>. Jamais en base, jamais en URL.
        </p>
        <Field label="URL de l'API Twenty (info)" hint="Cette valeur est aussi lue depuis TWENTY_API_URL de l'env.">
          <Input
            value={s.twenty.apiUrl}
            onChange={(e) => setS({ ...s, twenty: { apiUrl: e.target.value } })}
            placeholder="https://crm.mondomaine.fr"
          />
        </Field>
        {ping ? (
          ping.ok ? <Alert tone="success">Connexion Twenty OK.</Alert>
                  : <Alert tone="danger">Twenty : {ping.error}</Alert>
        ) : null}
      </Card>

      <Card className="p-5 space-y-4">
        <ConnHeader title="SMTP" state={conn.smtp} onTest={() => void testConnection("smtp")} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Host">
            <Input value={s.smtp.host} placeholder={envPlaceholder(s.envHints.smtp.host)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, host: e.target.value } })} />
          </Field>
          <Field label="Port">
            <Input type="number" value={s.smtp.port} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, port: Number(e.target.value) } })} />
          </Field>
          <Field label="Utilisateur">
            <Input value={s.smtp.user} placeholder={envPlaceholder(s.envHints.smtp.user)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, user: e.target.value } })} />
          </Field>
          <Field label="Mot de passe">
            <Input type="password" autoComplete="new-password" value={s.smtp.pass} placeholder={passPlaceholder(s.secrets.smtpPass)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, pass: e.target.value } })} />
          </Field>
          <Field label="From">
            <Input value={s.smtp.from} placeholder={envPlaceholder(s.envHints.smtp.from)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, from: e.target.value } })} />
          </Field>
          <Field label="BCC logs">
            <Input
              value={s.bccLogs ?? ""}
              onChange={(e) => setS({ ...s, bccLogs: e.target.value || null })}
              placeholder="logs@example.com"
            />
          </Field>
        </div>
        <Checkbox
          checked={s.smtp.secure}
          onChange={(e) => setS({ ...s, smtp: { ...s.smtp, secure: e.target.checked } })}
          label="TLS strict (secure)"
        />
      </Card>

      <Card className="p-5 space-y-4">
        <ConnHeader title="IMAP" state={conn.imap} onTest={() => void testConnection("imap")} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Host">
            <Input value={s.imap.host} placeholder={envPlaceholder(s.envHints.imap.host)} onChange={(e) => setS({ ...s, imap: { ...s.imap, host: e.target.value } })} />
          </Field>
          <Field label="Port">
            <Input type="number" value={s.imap.port} onChange={(e) => setS({ ...s, imap: { ...s.imap, port: Number(e.target.value) } })} />
          </Field>
          <Field label="Utilisateur">
            <Input value={s.imap.user} placeholder={envPlaceholder(s.envHints.imap.user)} onChange={(e) => setS({ ...s, imap: { ...s.imap, user: e.target.value } })} />
          </Field>
          <Field label="Mot de passe">
            <Input type="password" autoComplete="new-password" value={s.imap.pass} placeholder={passPlaceholder(s.secrets.imapPass)} onChange={(e) => setS({ ...s, imap: { ...s.imap, pass: e.target.value } })} />
          </Field>
          <Field label="Dossier d'archivage">
            <Input value={s.imap.archiveFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, archiveFolder: e.target.value } })} />
          </Field>
          <Field label="Dossier INBOX">
            <Input value={s.imap.inboxFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, inboxFolder: e.target.value } })} />
          </Field>
          <Field label="Dossier spam">
            <Input value={s.imap.spamFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, spamFolder: e.target.value } })} />
          </Field>
        </div>
      </Card>

      <SignatureEditor
        value={s.signature}
        onChange={(signature) => setS({ ...s, signature })}
        defaultTestTo={s.smtp.from || s.envHints.smtp.from || ""}
      />

      <Card className="p-5 space-y-4">
        <h2 className="font-medium">Génération de la salutation</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Modèle">
            <Input
              value={s.greeting.model}
              onChange={(e) => setS({ ...s, greeting: { ...s.greeting, model: e.target.value } })}
            />
          </Field>
          <Field label="Temperature">
            <Input
              type="number"
              step="0.1"
              min={0}
              max={1}
              value={s.greeting.temperature}
              onChange={(e) => setS({ ...s, greeting: { ...s.greeting, temperature: Number(e.target.value) } })}
            />
          </Field>
          <Field label="Max tokens">
            <Input
              type="number"
              value={s.greeting.maxTokens}
              onChange={(e) => setS({ ...s, greeting: { ...s.greeting, maxTokens: Number(e.target.value) } })}
            />
          </Field>
        </div>
        <Field label="Prompt système" hint="Éditable. Utilisé pour toutes les nouvelles salutations. L'humain peut toujours éditer une salutation à la main dans /mailing/contacts.">
          <Textarea
            rows={12}
            value={s.greeting.systemPrompt}
            onChange={(e) => setS({ ...s, greeting: { ...s.greeting, systemPrompt: e.target.value } })}
            className="font-mono text-xs"
          />
        </Field>
      </Card>

      <div className="flex justify-end">
        <Button variant="primary" onClick={save} disabled={busy}>Enregistrer</Button>
      </div>
    </div>
  );
}

interface ConnState {
  busy: boolean;
  result?: { ok: true; detail: string } | { ok: false; error: string };
}

function ConnHeader({ title, state, onTest }: { title: string; state: ConnState; onTest: () => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        <Button size="sm" onClick={onTest} disabled={state.busy} title="Teste la configuration enregistrée (enregistre d'abord tes modifications)">
          {state.busy ? "Test…" : "Tester la connexion"}
        </Button>
      </div>
      {state.result ? (
        state.result.ok ? (
          <Alert tone="success">{state.result.detail}</Alert>
        ) : (
          <Alert tone="danger">{title} : {state.result.error}</Alert>
        )
      ) : null}
    </div>
  );
}
