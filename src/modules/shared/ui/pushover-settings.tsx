"use client";

import * as React from "react";
import { BellRing } from "lucide-react";
import { Alert, Badge, Button, Card, Checkbox, Field, Input } from "./primitives";
import type { PushoverSecretSource, PushoverStatus } from "@/modules/shared/settings/repo";

function placeholder(src: PushoverSecretSource): string {
  if (src === "db") return "•••••••• enregistrée — laisser vide pour conserver";
  if (src === "env") return "définie dans .env — saisir pour surcharger";
  return "non définie";
}

export function PushoverSettings({ initial }: { initial: PushoverStatus }) {
  const [status, setStatus] = React.useState(initial);
  const [enabled, setEnabled] = React.useState(initial.enabled);
  const [userKey, setUserKey] = React.useState("");
  const [appToken, setAppToken] = React.useState("");
  const [busy, setBusy] = React.useState<null | "save" | "test">(null);
  const [msg, setMsg] = React.useState<null | { ok: boolean; text: string }>(null);

  const complete = (status.userKey !== "none" || userKey) && (status.appToken !== "none" || appToken);

  async function save() {
    setBusy("save");
    setMsg(null);
    try {
      const r = await fetch("/api/settings/pushover", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, userKey: userKey || null, appToken: appToken || null }),
      });
      const j = (await r.json().catch(() => ({}))) as { pushover?: PushoverStatus; error?: string };
      if (!r.ok || !j.pushover) throw new Error(j.error ?? `HTTP ${r.status}`);
      setStatus(j.pushover);
      setUserKey("");
      setAppToken("");
      setMsg({ ok: true, text: "Enregistré" });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setMsg(null);
    const r = await fetch("/api/settings/pushover/test", { method: "POST" });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setMsg(j.ok ? { ok: true, text: "Notification envoyée — vérifie ton téléphone." } : { ok: false, text: j.error ?? `HTTP ${r.status}` });
    setBusy(null);
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Notifications Pushover</h2>
        {status.enabled && complete ? <Badge tone="published">actives</Badge> : <Badge tone="draft">inactives</Badge>}
      </div>
      <p className="text-xs text-fg-muted">
        Réponses reçues, hard bounces, échecs d&apos;envoi, créneaux ratés, récap de chaque créneau.
      </p>
      <Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)} label="Activer les notifications" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="User key">
          <Input type="password" autoComplete="off" value={userKey} placeholder={placeholder(status.userKey)} onChange={(e) => setUserKey(e.target.value)} />
        </Field>
        <Field label="App token">
          <Input type="password" autoComplete="off" value={appToken} placeholder={placeholder(status.appToken)} onChange={(e) => setAppToken(e.target.value)} />
        </Field>
      </div>
      {enabled && !complete ? <Alert tone="warning">Activées mais incomplètes : il manque la user key ou l&apos;app token.</Alert> : null}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <div className="flex gap-2 justify-end">
        <Button onClick={() => void test()} disabled={busy !== null || !status.enabled}>
          <BellRing size={14} strokeWidth={1.5} />
          {busy === "test" ? "Envoi…" : "Envoyer une notif de test"}
        </Button>
        <Button variant="primary" onClick={() => void save()} disabled={busy !== null}>
          {busy === "save" ? "…" : "Enregistrer Pushover"}
        </Button>
      </div>
    </Card>
  );
}
