"use client";

import * as React from "react";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Tabs, Textarea } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { formatParis } from "@/modules/shared/luxon";
import type { MailSettingsForUi, SecretSource } from "@/modules/mailing/repositories/mail-settings-repo";
import type { ConnectionKind } from "@/modules/mailing/domain/setup";
import { SETTINGS_TABS, type SettingsTab } from "@/modules/mailing/domain/settings-tabs";
import { SignatureEditor } from "./signature-editor";
import { PushoverSettings } from "@/modules/shared/ui/pushover-settings";
import type { PushoverStatus } from "@/modules/shared/settings/repo";

export type SerializedCheck = { ok: boolean; at: string; detail: string };

interface Props {
  initialSettings: MailSettingsForUi;
  twentyConfigured: boolean;
  pushover: PushoverStatus;
  checks: Partial<Record<ConnectionKind, SerializedCheck>>;
  initialTab: SettingsTab;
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

const TAB_LABEL: Record<SettingsTab, string> = {
  mode: "Mode d'envoi",
  smtp: "Envoi (SMTP)",
  imap: "Réception (IMAP)",
  twenty: "Twenty",
  signature: "Signature",
  salutations: "Salutations IA",
  notifications: "Notifications",
};

type Editable = Pick<MailSettingsForUi, "smtp" | "imap" | "twenty" | "greeting" | "signature" | "bccLogs" | "paused" | "dryRun">;

function editable(s: MailSettingsForUi): Editable {
  return {
    smtp: s.smtp,
    imap: s.imap,
    twenty: s.twenty,
    greeting: s.greeting,
    signature: s.signature,
    bccLogs: s.bccLogs,
    paused: s.paused,
    dryRun: s.dryRun,
  };
}

interface ConnState {
  busy: boolean;
  result?: { ok: true; detail: string } | { ok: false; error: string };
}

// Réglages en onglets (?onglet=…), chacun avec son état (✓ connexion testée,
// ✕ échec) et son bouton Enregistrer. Les modifications non enregistrées
// sont signalées et protégées à la fermeture de la page.
export function SettingsEditor({ initialSettings, twentyConfigured, pushover, checks: initialChecks, initialTab }: Props) {
  const { toast } = useFeedback();
  const [s, setS] = React.useState<MailSettingsForUi>(initialSettings);
  const [saved, setSaved] = React.useState<Editable>(editable(initialSettings));
  const [tab, setTab] = React.useState<SettingsTab>(initialTab);
  const [busy, setBusy] = React.useState(false);
  const [checks, setChecks] = React.useState(initialChecks);
  const [conn, setConn] = React.useState<Record<ConnectionKind, ConnState>>({
    smtp: { busy: false },
    imap: { busy: false },
    twenty: { busy: false },
  });

  const dirty = JSON.stringify(editable(s)) !== JSON.stringify(saved);

  React.useEffect(() => {
    window.history.replaceState(null, "", tab === "mode" ? "/mailing/settings" : `/mailing/settings?onglet=${tab}`);
  }, [tab]);

  React.useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/mailing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editable(s)),
      });
      const j = (await res.json().catch(() => ({}))) as { settings?: MailSettingsForUi; error?: string };
      if (!res.ok || !j.settings) throw new Error(j.error ?? `HTTP ${res.status}`);
      setS(j.settings);
      setSaved(editable(j.settings));
      toast({ tone: "success", text: "Réglages enregistrés" });
    } catch (e) {
      toast({ tone: "error", text: `Non enregistré : ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  async function testConnection(kind: ConnectionKind) {
    setConn((c) => ({ ...c, [kind]: { busy: true } }));
    const url = kind === "twenty" ? "/api/mailing/twenty/ping" : `/api/mailing/connection/${kind}`;
    const r = await fetch(url, { method: "POST" });
    const j = (await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }))) as
      | { ok: true; detail: string }
      | { ok: false; error: string };
    setConn((c) => ({ ...c, [kind]: { busy: false, result: j } }));
    setChecks((c) => ({ ...c, [kind]: { ok: j.ok, at: new Date().toISOString(), detail: j.ok ? j.detail : j.error } }));
  }

  function mark(t: SettingsTab): string {
    if (t === "smtp" || t === "imap" || t === "twenty") {
      const c = checks[t];
      return c ? (c.ok ? " ✓" : " ✕") : "";
    }
    if (t === "signature") return s.signature.enabled ? " ✓" : "";
    if (t === "notifications") return pushover.enabled ? " ✓" : "";
    return "";
  }

  const saveBar = (
    <div className="flex items-center justify-end gap-3 pt-2">
      {dirty ? (
        <span className="text-sm text-accent" role="status">
          ● Modifications non enregistrées
        </span>
      ) : null}
      <Button variant="primary" onClick={() => void save()} disabled={busy || !dirty}>
        {busy ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </div>
  );

  return (
    <div className="p-8 space-y-6 max-w-4xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Réglages</h1>
        {dirty ? <Badge tone="queued">non enregistré</Badge> : null}
      </header>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={SETTINGS_TABS.map((t) => ({ value: t, label: `${TAB_LABEL[t]}${mark(t)}` }))}
        className="flex-wrap"
      />

      {tab === "mode" ? (
        <Card className="p-5 space-y-4">
          <p className="text-sm text-fg-muted">Aussi disponibles en haut de la page Aujourd&apos;hui.</p>
          <div className="flex flex-col gap-3">
            <Checkbox
              checked={s.paused}
              onChange={(e) => setS({ ...s, paused: e.target.checked })}
              label={
                <span>
                  Suspendre les envois <span className="text-fg-muted">(plus aucun mail ne part)</span>
                </span>
              }
            />
            <Checkbox
              checked={s.dryRun}
              onChange={(e) => setS({ ...s, dryRun: e.target.checked })}
              label={
                <span>
                  Mode simulation <span className="text-fg-muted">(aucun mail réel ne part, Twenty n&apos;est pas modifié)</span>
                </span>
              }
            />
          </div>
          {saveBar}
        </Card>
      ) : null}

      {tab === "smtp" ? (
        <Card className="p-5 space-y-4">
          <ConnHeader title="Envoi des mails (SMTP)" state={conn.smtp} last={checks.smtp} onTest={() => void testConnection("smtp")} dirty={dirty} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Serveur">
              <Input value={s.smtp.host} placeholder={envPlaceholder(s.envHints.smtp.host)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, host: e.target.value } })} />
            </Field>
            <Field label="Port">
              <Input type="number" value={s.smtp.port} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, port: Number(e.target.value) } })} />
            </Field>
            <Field label="Utilisateur">
              <Input value={s.smtp.user} placeholder={envPlaceholder(s.envHints.smtp.user)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, user: e.target.value } })} />
            </Field>
            <Field label="Mot de passe">
              <Input
                type="password"
                autoComplete="new-password"
                value={s.smtp.pass}
                placeholder={passPlaceholder(s.secrets.smtpPass)}
                onChange={(e) => setS({ ...s, smtp: { ...s.smtp, pass: e.target.value } })}
              />
            </Field>
            <Field label="Expéditeur (From)" hint="Adresse affichée aux écoles, ex. « Pierre <pierre@domaine.fr> ».">
              <Input value={s.smtp.from} placeholder={envPlaceholder(s.envHints.smtp.from)} onChange={(e) => setS({ ...s, smtp: { ...s.smtp, from: e.target.value } })} />
            </Field>
            <Field label="Copie cachée de chaque envoi (BCC)" hint="Facultatif : une adresse qui reçoit une copie de tout ce qui part.">
              <Input value={s.bccLogs ?? ""} onChange={(e) => setS({ ...s, bccLogs: e.target.value || null })} placeholder="logs@example.com" />
            </Field>
          </div>
          <Checkbox
            checked={s.smtp.secure}
            onChange={(e) => setS({ ...s, smtp: { ...s.smtp, secure: e.target.checked } })}
            label="Connexion chiffrée dès le départ (TLS, port 465)"
          />
          {saveBar}
        </Card>
      ) : null}

      {tab === "imap" ? (
        <Card className="p-5 space-y-4">
          <ConnHeader title="Réception (IMAP)" state={conn.imap} last={checks.imap} onTest={() => void testConnection("imap")} dirty={dirty} />
          <p className="text-xs text-fg-muted">
            Sert à archiver chaque mail envoyé et à détecter les réponses et les adresses invalides (chaque jour à 7:00).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Serveur">
              <Input value={s.imap.host} placeholder={envPlaceholder(s.envHints.imap.host)} onChange={(e) => setS({ ...s, imap: { ...s.imap, host: e.target.value } })} />
            </Field>
            <Field label="Port">
              <Input type="number" value={s.imap.port} onChange={(e) => setS({ ...s, imap: { ...s.imap, port: Number(e.target.value) } })} />
            </Field>
            <Field label="Utilisateur">
              <Input value={s.imap.user} placeholder={envPlaceholder(s.envHints.imap.user)} onChange={(e) => setS({ ...s, imap: { ...s.imap, user: e.target.value } })} />
            </Field>
            <Field label="Mot de passe">
              <Input
                type="password"
                autoComplete="new-password"
                value={s.imap.pass}
                placeholder={passPlaceholder(s.secrets.imapPass)}
                onChange={(e) => setS({ ...s, imap: { ...s.imap, pass: e.target.value } })}
              />
            </Field>
            <Field label="Dossier d'archivage des envois">
              <Input value={s.imap.archiveFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, archiveFolder: e.target.value } })} />
            </Field>
            <Field label="Boîte de réception">
              <Input value={s.imap.inboxFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, inboxFolder: e.target.value } })} />
            </Field>
            <Field label="Dossier spam">
              <Input value={s.imap.spamFolder} onChange={(e) => setS({ ...s, imap: { ...s.imap, spamFolder: e.target.value } })} />
            </Field>
          </div>
          {saveBar}
        </Card>
      ) : null}

      {tab === "twenty" ? (
        <Card className="p-5 space-y-4">
          <ConnHeader title="Twenty CRM" state={conn.twenty} last={checks.twenty} onTest={() => void testConnection("twenty")} dirty={false} disabled={!twentyConfigured} />
          {twentyConfigured ? null : (
            <Alert tone="warning">
              <code className="font-mono">TWENTY_API_URL</code> ou <code className="font-mono">TWENTY_API_KEY</code> manque dans le
              fichier <code className="font-mono">.env</code>.
            </Alert>
          )}
          <p className="text-xs text-fg-muted">
            Le jeton vit uniquement dans <code className="font-mono">TWENTY_API_KEY</code> (.env), jamais en base ni dans une URL.
          </p>
          <Field label="URL de l'API Twenty (information)" hint="Lue depuis TWENTY_API_URL du .env.">
            <Input value={s.twenty.apiUrl} onChange={(e) => setS({ ...s, twenty: { apiUrl: e.target.value } })} placeholder="https://crm.mondomaine.fr" />
          </Field>
          {saveBar}
        </Card>
      ) : null}

      {tab === "signature" ? (
        <div className="space-y-2">
          <SignatureEditor value={s.signature} onChange={(signature) => setS({ ...s, signature })} defaultTestTo={s.smtp.from || s.envHints.smtp.from || ""} />
          {saveBar}
        </div>
      ) : null}

      {tab === "salutations" ? (
        <Card className="p-5 space-y-4">
          <p className="text-sm text-fg-muted">
            Avant le premier mail, l&apos;IA écrit une salutation pour chaque école (« Bonjour Madame Martin, »). Tu peux toujours la
            corriger à la main dans la fiche du contact.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Modèle">
              <Input value={s.greeting.model} onChange={(e) => setS({ ...s, greeting: { ...s.greeting, model: e.target.value } })} />
            </Field>
            <Field label="Créativité (temperature)" hint="0 = toujours pareil, 1 = plus varié.">
              <Input
                type="number"
                step="0.1"
                min={0}
                max={1}
                value={s.greeting.temperature}
                onChange={(e) => setS({ ...s, greeting: { ...s.greeting, temperature: Number(e.target.value) } })}
              />
            </Field>
            <Field label="Longueur max (tokens)">
              <Input type="number" value={s.greeting.maxTokens} onChange={(e) => setS({ ...s, greeting: { ...s.greeting, maxTokens: Number(e.target.value) } })} />
            </Field>
          </div>
          <Field label="Consignes données à l'IA (prompt système)" hint="Utilisées pour toutes les nouvelles salutations.">
            <Textarea
              rows={12}
              value={s.greeting.systemPrompt}
              onChange={(e) => setS({ ...s, greeting: { ...s.greeting, systemPrompt: e.target.value } })}
              className="font-mono text-xs"
            />
          </Field>
          {saveBar}
        </Card>
      ) : null}

      {tab === "notifications" ? <PushoverSettings initial={pushover} /> : null}
    </div>
  );
}

function ConnHeader({
  title,
  state,
  last,
  onTest,
  dirty,
  disabled,
}: {
  title: string;
  state: ConnState;
  last: SerializedCheck | undefined;
  onTest: () => void;
  dirty: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        <div className="flex items-center gap-3">
          {last && !state.result ? (
            <span className={last.ok ? "text-xs text-published" : "text-xs text-failed"}>
              {last.ok ? "✓ Connexion testée" : "✕ Échec du dernier test"} le {formatParis(new Date(last.at), "dd/LL HH:mm")}
            </span>
          ) : !last && !state.result ? (
            <span className="text-xs text-fg-muted">Jamais testé</span>
          ) : null}
          <Button
            size="sm"
            onClick={onTest}
            disabled={state.busy || disabled || dirty}
            title={dirty ? "Enregistre d'abord tes modifications : le test porte sur la configuration enregistrée" : undefined}
          >
            {state.busy ? "Test…" : "Tester la connexion"}
          </Button>
        </div>
      </div>
      {dirty ? <p className="text-xs text-fg-muted">Enregistre d&apos;abord : le test porte sur la configuration enregistrée.</p> : null}
      {state.result ? (
        state.result.ok ? (
          <Alert tone="success">{state.result.detail}</Alert>
        ) : (
          <Alert tone="danger">
            {title} : {state.result.error}
          </Alert>
        )
      ) : last && !last.ok ? (
        <Alert tone="danger">{last.detail}</Alert>
      ) : null}
    </div>
  );
}
