"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleX, Eye, FlaskConical, Send } from "lucide-react";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Select } from "@/modules/shared/ui/primitives";
import { formatParis } from "@/modules/shared/luxon";
import type { GreetingSource, TestMailInput } from "@/modules/mailing/domain/test-mail";
import type { TestMailPreview, TestMailSendResult } from "@/modules/mailing/services/test-mail";
import type { TwentyCompany } from "@/modules/mailing/twenty/types";
import { MODE_LABEL, STEP_LABEL, mailKindLabel, stepLabel } from "@/modules/mailing/domain/labels";

interface CampaignOption {
  _id: string;
  name: string;
  status: string;
}

interface RecentTest {
  _id: string;
  subject: string;
  to: string;
  status: string;
  kind: "sequence" | "campaign";
  sequenceStep: number | null;
  lastError: string | null;
  createdAt: string;
}

interface Props {
  campaigns: CampaignOption[];
  recent: RecentTest[];
  defaultTo: string;
  dryRun: boolean;
  signatureActive: boolean;
  initialSource: SourceValue;
  initialCompanyId: string;
}

export type SourceValue = "seq:0" | "seq:1" | "seq:2" | `camp:${string}`;

const GREETING_SOURCE_LABEL: Record<GreetingSource, string> = {
  override: "saisie",
  cache: "enregistrée pour ce contact",
  generated: "générée par l'IA (non enregistrée)",
  fallback: "repli « Bonjour, »",
};

const STATUS_TONE: Record<string, "published" | "failed" | "scheduled" | "draft"> = {
  sent: "published",
  failed: "failed",
  sending: "scheduled",
};

export function TestMailForm({ campaigns, recent, defaultTo, dryRun, signatureActive, initialSource, initialCompanyId }: Props) {
  const router = useRouter();
  const [source, setSource] = React.useState<SourceValue>(initialSource);
  const [companyId, setCompanyId] = React.useState<string>(initialCompanyId);
  const [greeting, setGreeting] = React.useState("");
  const [to, setTo] = React.useState(defaultTo);
  const [subjectPrefix, setSubjectPrefix] = React.useState(true);
  const [respectDryRun, setRespectDryRun] = React.useState(false);

  const [contacts, setContacts] = React.useState<TwentyCompany[] | null>(null);
  const [contactsError, setContactsError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");

  const [busy, setBusy] = React.useState<null | "preview" | "send">(null);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<TestMailPreview | null>(null);
  const [result, setResult] = React.useState<TestMailSendResult | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/mailing/contacts?limit=500")
      .then(async (r) => {
        const j = (await r.json()) as { contacts?: TwentyCompany[]; error?: string };
        if (cancelled) return;
        if (!r.ok) setContactsError(j.error ?? `HTTP ${r.status}`);
        else setContacts(j.contacts ?? []);
      })
      .catch((e: unknown) => !cancelled && setContactsError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredContacts = React.useMemo(() => {
    if (!contacts) return [];
    const needle = q.trim().toLowerCase();
    const list = needle
      ? contacts.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            (c.contactEmail?.primaryEmail ?? "").toLowerCase().includes(needle),
        )
      : contacts;
    return list.slice(0, 200);
  }, [contacts, q]);

  function payload(): TestMailInput {
    const src: TestMailInput["source"] = source.startsWith("camp:")
      ? { kind: "campaign", campaignId: source.slice(5) }
      : { kind: "sequence", step: Number(source.slice(4)) as 0 | 1 | 2 };
    return {
      source: src,
      companyId: companyId || null,
      greeting: greeting.trim() || null,
      to: to.trim(),
      subjectPrefix,
      respectDryRun,
    };
  }

  async function call(kind: "preview" | "send") {
    setBusy(kind);
    setError(null);
    if (kind === "send") setResult(null);
    try {
      const r = await fetch(`/api/mailing/test/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string } & Partial<
        TestMailPreview & TestMailSendResult
      >;
      if (!r.ok || !j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      if (kind === "preview") {
        setPreview(j as TestMailPreview);
      } else {
        const res = j as TestMailSendResult;
        setResult(res);
        setPreview(res.preview);
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const toValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim());

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <FlaskConical size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Tester un mail</h1>
          {dryRun ? <Badge tone="queued">{MODE_LABEL.dryRun}</Badge> : null}
          {signatureActive ? <Badge tone="published">signature HTML</Badge> : <Badge tone="draft">texte brut</Badge>}
        </div>
        <p className="text-sm text-fg-muted max-w-3xl">
          Prépare le vrai mail (texte, blocs, salutation, signature) pour l&apos;école choisie, puis l&apos;envoie à{" "}
          <b>ton adresse</b> exactement comme un envoi réel : programmation, envoi SMTP, enregistrement, copie IMAP.{" "}
          Twenty n&apos;est jamais modifié. Le test ne compte ni dans le maximum du jour, ni dans les statistiques, ni dans
          la détection des réponses.
        </p>
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4 min-w-0">
          <Card className="p-5 space-y-4">
            <h2 className="font-medium">Contenu</h2>
            <Field label="Mail à tester">
              <Select value={source} onChange={(e) => setSource(e.target.value as SourceValue)}>
                <optgroup label="Séquence automatique">
                  <option value="seq:0">{STEP_LABEL[0]}</option>
                  <option value="seq:1">{STEP_LABEL[1]}</option>
                  <option value="seq:2">{STEP_LABEL[2]}</option>
                </optgroup>
                {campaigns.length > 0 ? (
                  <optgroup label="Campagnes">
                    {campaigns.map((c) => (
                      <option key={c._id} value={`camp:${c._id}`}>
                        {c.name} ({c.status})
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </Select>
            </Field>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="font-medium">Contact modèle</h2>
            <p className="text-xs text-fg-muted">
              Sert à la salutation et, pour les relances, au fil de discussion (In-Reply-To). Son adresse n&apos;est{" "}
              <b>pas</b> utilisée.
            </p>
            {contactsError ? <Alert tone="warning">Contacts Twenty indisponibles : {contactsError}</Alert> : null}
            <Input
              type="search"
              aria-label="Rechercher le contact modèle"
              placeholder={contacts ? `Rechercher parmi ${contacts.length} contacts…` : "Chargement des contacts…"}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              disabled={!contacts}
            />
            <Select aria-label="Contact modèle" value={companyId} onChange={(e) => setCompanyId(e.target.value)} disabled={!contacts}>
              <option value="">— Aucun contact (salutation saisie ou « Bonjour, ») —</option>
              {filteredContacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.status ? ` · ${c.status}` : ""}
                  {c.followupCount > 0 ? ` · ${c.followupCount >= 3 ? "séquence terminée" : `${stepLabel(c.followupCount)} à venir`}` : ""}
                </option>
              ))}
            </Select>
            <Field label="Salutation imposée (facultatif)" hint="Prioritaire sur celle du contact.">
              <Input value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder="Bonjour l'équipe d'Acme," />
            </Field>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="font-medium">Destinataire</h2>
            <Field label="Adresse de test" error={to && !toValid ? "Adresse invalide" : null}>
              <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="moi@exemple.fr" />
            </Field>
            <div className="space-y-2">
              <Checkbox
                checked={subjectPrefix}
                onChange={(e) => setSubjectPrefix(e.target.checked)}
                label={<span>Préfixer l&apos;objet par <span className="font-mono">[TEST]</span></span>}
              />
              {dryRun ? (
                <Checkbox
                  checked={respectDryRun}
                  onChange={(e) => setRespectDryRun(e.target.checked)}
                  label={<span>Respecter le mode simulation <span className="text-fg-muted">(rien ne part, l&apos;envoi est seulement noté)</span></span>}
                />
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={() => void call("preview")} disabled={busy !== null || !toValid}>
                <Eye size={14} strokeWidth={1.5} />
                {busy === "preview" ? "Rendu…" : "Prévisualiser"}
              </Button>
              <Button variant="primary" onClick={() => void call("send")} disabled={busy !== null || !toValid}>
                <Send size={14} strokeWidth={1.5} />
                {busy === "send" ? "Envoi…" : "Envoyer le test"}
              </Button>
            </div>
          </Card>
        </div>

        <div className="space-y-4 min-w-0">
          {result ? <ResultCard result={result} /> : null}
          {preview ? (
            <PreviewCard preview={preview} />
          ) : (
            <Card className="p-8 text-center text-sm text-fg-muted">
              « Prévisualiser » affiche le mail exactement tel qu&apos;il partirait, sans rien écrire.
            </Card>
          )}
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-mono uppercase tracking-wider text-fg-muted">Derniers tests</h2>
        {recent.length === 0 ? (
          <Card className="p-4 text-sm text-fg-muted">Aucun test pour l&apos;instant.</Card>
        ) : (
          <Card className="divide-y divide-border">
            {recent.map((t) => (
              <div key={t._id} className="px-4 py-2.5 flex items-center gap-3 text-sm min-w-0">
                <Badge tone={STATUS_TONE[t.status] ?? "draft"}>{t.status}</Badge>
                <span className="font-mono text-xs text-fg-muted shrink-0">
                  {formatParis(new Date(t.createdAt), "dd/LL HH:mm")}
                </span>
                <span className="font-mono text-xs text-fg-muted shrink-0">
                  {mailKindLabel(t.kind, t.sequenceStep)}
                </span>
                <span className="truncate">{t.subject}</span>
                <span className="font-mono text-xs text-fg-muted ml-auto shrink-0">{t.to}</span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}

function PreviewCard({ preview }: { preview: TestMailPreview }) {
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Aperçu</h2>
        {preview.willSendForReal ? (
          <Badge tone="published">envoi réel</Badge>
        ) : (
          <Badge tone="queued">simulation — rien ne partira</Badge>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-fg-muted">Sujet</dt>
        <dd className="font-medium text-sm">{preview.subject}</dd>
        <dt className="text-fg-muted">Salutation</dt>
        <dd>
          <span className="font-mono">{preview.greeting}</span>{" "}
          <span className="text-fg-muted">— {GREETING_SOURCE_LABEL[preview.greetingSource]}</span>
        </dd>
        <dt className="text-fg-muted">Contact</dt>
        <dd>{preview.companyName ?? "—"}</dd>
        <dt className="text-fg-muted">Fil</dt>
        <dd className="font-mono break-all">
          {preview.threading?.inReplyTo ? `In-Reply-To ${preview.threading.inReplyTo}` : "nouveau fil"}
        </dd>
      </dl>
      {preview.html ? (
        <iframe
          title="Aperçu HTML"
          sandbox=""
          srcDoc={preview.html}
          className="w-full h-96 rounded-md border border-border bg-fg"
        />
      ) : null}
      <div className="text-xs font-mono uppercase tracking-wider text-fg-muted">Partie texte</div>
      <pre className="text-xs whitespace-pre-wrap font-mono text-fg-muted max-h-72 overflow-y-auto border border-border rounded p-2 bg-surface">
        {preview.text}
      </pre>
    </Card>
  );
}

function ResultCard({ result }: { result: TestMailSendResult }) {
  const sent = result.status === "sent";
  const steps: Array<{ label: string; ok: boolean | null; detail: string }> = [
    { label: "Mail programmé (test)", ok: true, detail: result.queueId },
    {
      label: result.log?.dryRun ? "Envoi SMTP (simulé)" : "Envoi SMTP",
      ok: sent,
      detail: sent ? (result.messageId ?? "") : (result.lastError ?? result.status),
    },
    { label: "Noté dans les envois", ok: result.log !== null, detail: result.log?.id ?? "non écrit" },
    {
      label: "Copie dans le dossier IMAP",
      ok: result.log?.dryRun ? null : (result.log?.imapArchived ?? false),
      detail: result.log?.dryRun ? "ignorée en simulation" : result.log?.imapArchived ? "archivé" : "non archivé (IMAP non configuré ou en échec)",
    },
    { label: "Mise à jour Twenty", ok: null, detail: "jamais pour un test" },
  ];
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Résultat</h2>
        <Badge tone={sent ? "published" : "failed"}>{result.status}</Badge>
      </div>
      <ul className="space-y-1.5">
        {steps.map((s) => (
          <li key={s.label} className="flex items-start gap-2 text-sm">
            {s.ok === true ? (
              <CheckCircle2 size={15} strokeWidth={1.5} className="text-published shrink-0 mt-0.5" />
            ) : s.ok === false ? (
              <CircleX size={15} strokeWidth={1.5} className="text-failed shrink-0 mt-0.5" />
            ) : (
              <span className="w-[15px] shrink-0 text-center text-fg-muted">·</span>
            )}
            <span className="shrink-0">{s.label}</span>
            <span className="font-mono text-xs text-fg-muted break-all ml-auto text-right">{s.detail}</span>
          </li>
        ))}
      </ul>
      {sent && !result.log?.dryRun ? (
        <p className="text-xs text-fg-muted">Vérifie la boîte de réception (et le dossier spam) de l&apos;adresse de test.</p>
      ) : null}
    </Card>
  );
}
