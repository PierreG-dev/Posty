"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Send } from "lucide-react";
import { Alert, Button, Card, Field, Input, Label, Select, Textarea } from "@/modules/shared/ui/primitives";
import { useFeedback } from "@/modules/shared/ui/feedback";
import { cn } from "@/modules/shared/ui/cn";
import type { MailSettings } from "@/modules/mailing/domain/mail-settings";
import type { MailTemplate, SequenceStep } from "@/modules/mailing/domain/mail-templates";
import type { MailBlock } from "@/modules/mailing/domain/mail-blocks";
import type { TwentyCompany } from "@/modules/mailing/twenty/types";
import type { TestMailPreview } from "@/modules/mailing/services/test-mail";
import { renderSubject, renderTemplate, TemplateRenderError } from "@/modules/mailing/domain/render-template";
import { SETTING_LABEL, stepLabel } from "@/modules/mailing/domain/labels";
import { mailParamFromStep } from "@/modules/mailing/domain/mail-param";
import { cadenceSummary, type Cadence } from "@/modules/mailing/domain/cadence";
import { BlocksSection } from "./blocks-section";

const DAYS_FR = ["", "lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
const STEPS = [0, 1, 2] as const;
const EXAMPLE_GREETING = "Bonjour Madame Martin,";

interface Props {
  initialSettings: MailSettings;
  initialTemplates: MailTemplate[];
  initialBlocks: MailBlock[];
  initialStep: SequenceStep;
}

interface TplState {
  step: SequenceStep;
  subject: string;
  body: string;
  blockIds: string[];
}

function ensureThreeTemplates(list: MailTemplate[]): TplState[] {
  const byStep = new Map(list.map((t) => [t.step, t]));
  return STEPS.map((step) => {
    const t = byStep.get(step);
    return t ? { step, subject: t.subject, body: t.body, blockIds: [...t.blockIds] } : { step, subject: "", body: "", blockIds: [] };
  });
}

function cadenceOf(s: MailSettings): Cadence {
  return { sendDays: s.sendDays, dailyCap: s.dailyCap, jitter: s.jitter, sequence: s.sequence, blackouts: s.blackouts };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Éditeur de la séquence : une frise (premier mail → relances, délais
// éditables) sert de navigation ; un seul « Enregistrer » ; l'aperçu est
// rendu par le serveur pour un vrai contact avec la vraie signature
// (brouillon non enregistré compris). Le mail affiché est dans l'URL (?mail=).
export function SequenceEditor({ initialSettings, initialTemplates, initialBlocks, initialStep }: Props) {
  const { toast } = useFeedback();
  const [cadence, setCadence] = React.useState<Cadence>(cadenceOf(initialSettings));
  const [savedCadence, setSavedCadence] = React.useState<Cadence>(cadenceOf(initialSettings));
  const [templates, setTemplates] = React.useState<TplState[]>(ensureThreeTemplates(initialTemplates));
  const [savedTemplates, setSavedTemplates] = React.useState<TplState[]>(ensureThreeTemplates(initialTemplates));
  const [blocks, setBlocks] = React.useState<MailBlock[]>(initialBlocks);
  const [step, setStep] = React.useState<SequenceStep>(initialStep);
  const [busy, setBusy] = React.useState(false);

  const cadenceDirty = !same(cadence, savedCadence);
  const dirtySteps = STEPS.filter((s) => !same(templates[s], savedTemplates[s]));
  const dirtyCount = dirtySteps.length + (cadenceDirty ? 1 : 0);

  // Garde : quitter la page avec des modifications non enregistrées.
  React.useEffect(() => {
    if (dirtyCount === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirtyCount]);

  React.useEffect(() => {
    window.history.replaceState(null, "", `/mailing/sequence?mail=${mailParamFromStep(step)}`);
  }, [step]);

  async function saveAll() {
    const badPeriod = cadence.blackouts.findIndex((b) => !b.from || !b.to || b.to < b.from);
    if (badPeriod >= 0) {
      toast({ tone: "error", text: `Période sans envoi n°${badPeriod + 1} : renseigne une date de début et une date de fin (fin après le début).` });
      return;
    }
    setBusy(true);
    const errors: string[] = [];
    try {
      if (cadenceDirty) {
        const res = await fetch("/api/mailing/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cadence),
        });
        const j = (await res.json().catch(() => ({}))) as { settings?: MailSettings; error?: string };
        if (!res.ok || !j.settings) errors.push(`Rythme d'envoi : ${j.error ?? `HTTP ${res.status}`}`);
        else {
          setCadence(cadenceOf(j.settings));
          setSavedCadence(cadenceOf(j.settings));
        }
      }
      for (const s of dirtySteps) {
        const t = templates[s];
        if (!t) continue;
        if (!t.subject.trim() || !t.body.trim()) {
          errors.push(`${stepLabel(s)} : objet et message obligatoires`);
          continue;
        }
        const res = await fetch("/api/mailing/templates", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(t),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          errors.push(`${stepLabel(s)} : ${j.error ?? `HTTP ${res.status}`}`);
        } else {
          setSavedTemplates((prev) => prev.map((x) => (x.step === s ? t : x)));
        }
      }
    } finally {
      setBusy(false);
    }
    if (errors.length > 0) toast({ tone: "error", text: `Non enregistré — ${errors.join(" · ")}` });
    else toast({ tone: "success", text: "Séquence enregistrée" });
  }

  function discard() {
    setCadence(savedCadence);
    setTemplates(savedTemplates);
  }

  const tpl = templates[step] ?? { step, subject: "", body: "", blockIds: [] };

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Séquence automatique</h1>
          <p className="text-sm text-fg-muted mt-1 max-w-2xl">
            Les 3 mails envoyés automatiquement à chaque école en suivi automatique : un premier mail, puis deux relances si
            elle ne répond pas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {dirtyCount > 0 ? (
            <span className="text-sm text-accent" role="status">
              ● {dirtyCount} modification{dirtyCount > 1 ? "s" : ""} non enregistrée{dirtyCount > 1 ? "s" : ""}
            </span>
          ) : (
            <span className="text-sm text-fg-muted">Tout est enregistré</span>
          )}
          {dirtyCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={discard} disabled={busy}>
              Annuler les modifications
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => void saveAll()} disabled={busy || dirtyCount === 0}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </header>

      <Timeline
        step={step}
        onSelect={setStep}
        delays={cadence.sequence.delays}
        dirtySteps={dirtySteps}
        onDelay={(i, v) => {
          const delays = [...cadence.sequence.delays];
          delays[i] = v;
          setCadence({ ...cadence, sequence: { ...cadence.sequence, delays } });
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <TemplateEditor
          tpl={tpl}
          blocks={blocks}
          onChange={(next) => setTemplates((prev) => prev.map((x) => (x.step === next.step ? next : x)))}
        />
        <PreviewPanel tpl={tpl} blocks={blocks} dirty={dirtySteps.includes(step)} />
      </div>

      <details className="rounded-lg border border-border bg-surface">
        <summary className="cursor-pointer px-5 py-3 text-sm">
          <span className="font-medium">Rythme d&apos;envoi</span> <span className="text-fg-muted">· {cadenceSummary(cadence)}</span>
          {cadenceDirty ? <span className="text-accent"> · modifié</span> : null}
        </summary>
        <div className="border-t border-border p-5">
          <CadenceEditor cadence={cadence} onChange={setCadence} />
        </div>
      </details>

      <details className="rounded-lg border border-border bg-surface">
        <summary className="cursor-pointer px-5 py-3 text-sm">
          <span className="font-medium">Blocs réutilisables</span> <span className="text-fg-muted">({blocks.length})</span>
        </summary>
        <div className="border-t border-border p-5">
          <BlocksSection blocks={blocks} onChanged={setBlocks} />
        </div>
      </details>
    </div>
  );
}

function Timeline({
  step,
  onSelect,
  delays,
  dirtySteps,
  onDelay,
}: {
  step: SequenceStep;
  onSelect: (s: SequenceStep) => void;
  delays: number[];
  dirtySteps: SequenceStep[];
  onDelay: (i: number, v: number) => void;
}) {
  return (
    <nav aria-label="Mails de la séquence" className="flex flex-wrap items-center gap-2">
      {STEPS.map((s) => (
        <React.Fragment key={s}>
          {s > 0 ? (
            <label className="flex items-center gap-1.5 text-xs text-fg-muted">
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden />
              <Input
                type="number"
                min={0}
                className="w-16 py-1 text-center"
                aria-label={`Jours entre « ${stepLabel(s - 1)} » et « ${stepLabel(s)} »`}
                value={delays[s - 1] ?? 0}
                onChange={(e) => onDelay(s - 1, Number(e.target.value))}
              />
              jours
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden />
            </label>
          ) : null}
          <button
            type="button"
            onClick={() => onSelect(s)}
            aria-current={s === step ? "step" : undefined}
            className={cn(
              "rounded-md border px-4 py-2 text-sm transition-colors",
              s === step ? "border-accent bg-accent/15 text-fg font-medium" : "border-border bg-surface text-fg-muted hover:text-fg",
            )}
          >
            {stepLabel(s)}
            {dirtySteps.includes(s) ? (
              <span className="text-accent" aria-label="(modifié)">
                {" "}
                ●
              </span>
            ) : null}
          </button>
        </React.Fragment>
      ))}
    </nav>
  );
}

function TemplateEditor({ tpl, blocks, onChange }: { tpl: TplState; blocks: MailBlock[]; onChange: (next: TplState) => void }) {
  const bodyRef = React.useRef<HTMLTextAreaElement>(null);

  // Insère au curseur (ou à la fin) et replace le curseur après le texte.
  function insert(text: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? tpl.body.length;
    const end = el?.selectionEnd ?? tpl.body.length;
    onChange({ ...tpl, body: tpl.body.slice(0, start) + text + tpl.body.slice(end) });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="font-medium">{stepLabel(tpl.step)}</h2>
        {tpl.step > 0 ? (
          <p className="text-xs text-fg-muted mt-1">
            Envoyé dans le même fil que le mail précédent, seulement si l&apos;école n&apos;a pas répondu.
          </p>
        ) : null}
      </div>

      <Field label="Objet">
        <Input value={tpl.subject} onChange={(e) => onChange({ ...tpl, subject: e.target.value })} />
      </Field>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={`body-${tpl.step}`} className="mb-0">
            Message
          </Label>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-fg-muted">Insérer :</span>
            <Button size="sm" type="button" onClick={() => insert("{{GREETING}}")}>
              Salutation
            </Button>
            {blocks.length > 0 ? (
              <Select
                aria-label="Insérer un bloc dans le message"
                className="w-40 py-1 text-xs"
                value=""
                onChange={(e) => {
                  if (e.target.value) insert(`{{BLOCK:${e.target.value}}}`);
                }}
              >
                <option value="">Bloc…</option>
                {blocks.map((b) => (
                  <option key={b._id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
        </div>
        <Textarea
          id={`body-${tpl.step}`}
          ref={bodyRef}
          rows={14}
          value={tpl.body}
          onChange={(e) => onChange({ ...tpl, body: e.target.value })}
          className="font-mono text-xs"
          aria-describedby={`body-hint-${tpl.step}`}
        />
        <p id={`body-hint-${tpl.step}`} className="text-xs text-fg-muted">
          <span className="font-mono">{"{{GREETING}}"}</span> devient la salutation de l&apos;école (« {EXAMPLE_GREETING} »). La
          signature est ajoutée automatiquement à l&apos;envoi.
        </p>
      </div>

      <Field label="Blocs ajoutés à la fin du message">
        <div className="flex flex-wrap gap-2">
          {blocks.length === 0 ? <p className="text-xs text-fg-muted">Aucun bloc — crée-en un dans « Blocs réutilisables ».</p> : null}
          {blocks.map((b) => {
            const active = tpl.blockIds.includes(b._id);
            return (
              <button
                key={b._id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  const next = active ? tpl.blockIds.filter((id) => id !== b._id) : [...tpl.blockIds, b._id];
                  onChange({ ...tpl, blockIds: next });
                }}
                className={cn(
                  "text-xs px-2 py-1 rounded border",
                  active ? "bg-accent/15 text-accent border-accent/30" : "bg-surface-2 text-fg-muted border-border",
                )}
              >
                {active ? "✓ " : ""}
                {b.name}
              </button>
            );
          })}
        </div>
      </Field>
    </Card>
  );
}

type ContactLite = Pick<TwentyCompany, "id" | "name">;

function PreviewPanel({ tpl, blocks, dirty }: { tpl: TplState; blocks: MailBlock[]; dirty: boolean }) {
  const [contacts, setContacts] = React.useState<ContactLite[] | null>(null);
  const [companyId, setCompanyId] = React.useState("");
  const [preview, setPreview] = React.useState<TestMailPreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/mailing/contacts?limit=500&status=PROSPECT")
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as { contacts?: ContactLite[] };
        if (!cancelled) setContacts((j.contacts ?? []).map((c) => ({ id: c.id, name: c.name })));
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Rendu local immédiat (salutation d'exemple, sans signature) : retour
  // instantané pendant la frappe, et repli si le serveur ne répond pas.
  const local = React.useMemo(() => {
    try {
      const used = blocks.filter((b) => tpl.blockIds.includes(b._id));
      return {
        subject: renderSubject(tpl.subject, { greeting: EXAMPLE_GREETING }),
        body: renderTemplate(tpl.body, { greeting: EXAMPLE_GREETING }, used),
        error: null as string | null,
      };
    } catch (e) {
      return { subject: "", body: "", error: e instanceof TemplateRenderError ? e.message : String(e) };
    }
  }, [tpl, blocks]);

  // Rendu serveur (vrai contact + vraie signature), après une pause de frappe.
  React.useEffect(() => {
    if (local.error || !tpl.body.trim()) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch("/api/mailing/test/preview", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: { kind: "sequence", step: tpl.step },
          companyId: companyId || null,
          greeting: companyId ? null : EXAMPLE_GREETING,
          subjectPrefix: false,
          draftTemplate: { subject: tpl.subject, body: tpl.body, blockIds: tpl.blockIds },
        }),
      })
        .then(async (r) => {
          const j = (await r.json().catch(() => ({}))) as Partial<TestMailPreview> & { ok?: boolean; error?: string };
          if (!r.ok || !j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
          setPreview(j as TestMailPreview);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    }, 600);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [tpl, companyId, local.error]);

  const testHref = `/mailing/test?mail=${mailParamFromStep(tpl.step)}${companyId ? `&contact=${encodeURIComponent(companyId)}` : ""}`;

  return (
    <Card className="p-5 space-y-3 lg:sticky lg:top-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Aperçu</h2>
        {loading ? <span className="text-xs text-fg-muted">mise à jour…</span> : null}
      </div>
      <Field label="Pour l'école" hint="Salutation et fil de discussion de cette école. Sans école : salutation d'exemple.">
        <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} disabled={!contacts}>
          <option value="">— Exemple ({EXAMPLE_GREETING}) —</option>
          {(contacts ?? []).slice(0, 300).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>

      {local.error ? (
        <Alert tone="danger">{local.error}</Alert>
      ) : (
        <>
          <div className="text-sm">
            <span className="text-fg-muted text-xs">Objet : </span>
            <span className="font-medium">{preview?.subject ?? local.subject}</span>
          </div>
          {error ? <Alert tone="warning">Aperçu complet indisponible ({error}) — aperçu simplifié ci-dessous.</Alert> : null}
          {preview?.html ? (
            <iframe
              title={`Aperçu de « ${stepLabel(tpl.step)} »`}
              sandbox=""
              srcDoc={preview.html}
              className="w-full h-[28rem] rounded-md border border-border bg-fg"
            />
          ) : (
            <pre className="text-xs whitespace-pre-wrap font-sans rounded-md border border-border bg-bg p-4 max-h-[28rem] overflow-y-auto">
              {preview?.text ?? local.body}
            </pre>
          )}
          {preview ? (
            <p className="text-[11px] text-fg-muted">
              Salutation : <span className="font-mono">{preview.greeting}</span>
              {preview.html ? " · signature HTML incluse" : " · texte brut"}
            </p>
          ) : null}
        </>
      )}

      <div className="pt-2 border-t border-border">
        {dirty ? (
          <p className="text-xs text-fg-muted">Enregistre ce mail pour pouvoir te l&apos;envoyer en test.</p>
        ) : (
          <Link href={testHref}>
            <Button size="sm">
              <Send size={14} strokeWidth={1.5} />
              M&apos;envoyer ce mail en test
            </Button>
          </Link>
        )}
      </div>
    </Card>
  );
}

function CadenceEditor({ cadence, onChange }: { cadence: Cadence; onChange: (c: Cadence) => void }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label={SETTING_LABEL.dailyCap} hint="Tous types confondus. Les relances passent en priorité, puis les premiers mails, puis les campagnes.">
          <Input
            type="number"
            min={1}
            max={500}
            value={cadence.dailyCap}
            onChange={(e) => onChange({ ...cadence, dailyCap: Number(e.target.value) })}
          />
        </Field>
        <Field label="Écart min. entre deux mails (s)" hint="Un délai aléatoire entre deux envois rend l'envoi plus naturel.">
          <Input
            type="number"
            min={0}
            value={cadence.jitter.minSeconds}
            onChange={(e) => onChange({ ...cadence, jitter: { ...cadence.jitter, minSeconds: Number(e.target.value) } })}
          />
        </Field>
        <Field label="Écart max. entre deux mails (s)">
          <Input
            type="number"
            min={0}
            value={cadence.jitter.maxSeconds}
            onChange={(e) => onChange({ ...cadence, jitter: { ...cadence.jitter, maxSeconds: Number(e.target.value) } })}
          />
        </Field>
      </div>

      <Field
        label="Heures d'envoi (jour de la semaine + heure)"
        hint="Les mails programmés partent à ces moments-là. Les délais des relances se règlent sur la frise en haut."
      >
        <div className="space-y-2">
          {cadence.sendDays.map((d, i) => (
            <div key={i} className="flex items-center gap-2">
              <select
                aria-label={`Jour d'envoi ${i + 1}`}
                className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-fg"
                value={d.dayOfWeek}
                onChange={(e) => {
                  const copy = [...cadence.sendDays];
                  copy[i] = { ...d, dayOfWeek: Number(e.target.value) };
                  onChange({ ...cadence, sendDays: copy });
                }}
              >
                {DAYS_FR.slice(1).map((label, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {label}
                  </option>
                ))}
              </select>
              <Input
                type="time"
                aria-label={`Heure d'envoi ${i + 1}`}
                className="w-32"
                value={d.time}
                onChange={(e) => {
                  const copy = [...cadence.sendDays];
                  copy[i] = { ...d, time: e.target.value };
                  onChange({ ...cadence, sendDays: copy });
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Retirer l'heure d'envoi ${i + 1}`}
                onClick={() => onChange({ ...cadence, sendDays: cadence.sendDays.filter((_, j) => j !== i) })}
              >
                Retirer
              </Button>
            </div>
          ))}
          <Button size="sm" onClick={() => onChange({ ...cadence, sendDays: [...cadence.sendDays, { dayOfWeek: 2, time: "10:30" }] })}>
            + Ajouter une heure d&apos;envoi
          </Button>
        </div>
      </Field>

      <Field
        label="Périodes sans envoi (vacances scolaires, ponts…)"
        hint="Dates incluses. Pendant une période, rien ne part : les mails programmés attendent la première heure d'envoi qui suit."
      >
        <div className="space-y-2">
          {cadence.blackouts.length === 0 ? <p className="text-xs text-fg-muted">Aucune période. Exemple : vacances de Noël du 19/12 au 04/01.</p> : null}
          {cadence.blackouts.map((b, i) => {
            const set = (patch: Partial<typeof b>) =>
              onChange({ ...cadence, blackouts: cadence.blackouts.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            const invalid = b.from && b.to && b.to < b.from;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input type="date" className="w-40" aria-label={`Début de la période ${i + 1}`} value={b.from} onChange={(e) => set({ from: e.target.value })} />
                <span className="text-xs text-fg-muted">au</span>
                <Input type="date" className="w-40" aria-label={`Fin de la période ${i + 1}`} value={b.to} onChange={(e) => set({ to: e.target.value })} />
                <Input className="w-56" aria-label={`Nom de la période ${i + 1}`} placeholder="Vacances de Noël" value={b.label} onChange={(e) => set({ label: e.target.value })} />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Retirer la période ${i + 1}`}
                  onClick={() => onChange({ ...cadence, blackouts: cadence.blackouts.filter((_, j) => j !== i) })}
                >
                  Retirer
                </Button>
                {invalid ? <span className="text-xs text-failed" role="alert">La fin doit être après le début</span> : null}
              </div>
            );
          })}
          <Button size="sm" onClick={() => onChange({ ...cadence, blackouts: [...cadence.blackouts, { from: "", to: "", label: "" }] })}>
            + Ajouter une période sans envoi
          </Button>
        </div>
      </Field>
    </div>
  );
}
