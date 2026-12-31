"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import { EXCLUSION_LABELS, AUTO_HANDLED_OFF_LABEL } from "@/modules/mailing/services/campaigns-audience";
import type { ExclusionReason } from "@/modules/mailing/domain/campaigns";
import { estimateCampaign } from "@/modules/mailing/domain/schedule";
import type { SendDay } from "@/modules/mailing/domain/mail-settings";
import type { Blackout } from "@/modules/mailing/domain/blackout";
import { CAMPAIGN_STEPS, CAMPAIGN_STEP_LABEL, type CampaignStep } from "@/modules/mailing/domain/campaign-steps";
import { useFeedback } from "@/modules/shared/ui/feedback";

// Assistant de campagne en 3 étapes (?etape=message|destinataires|verifier) :
// le message, les écoles, puis la vérification (estimation de durée, exclus,
// aperçu, test) avant de programmer. Un seul composant, un seul état : passer
// d'une étape à l'autre ne perd rien. Édition libre tant que status ===
// 'draft' ; une fois programmée, l'écran de suivi prend le relais.

interface Block {
  _id: string;
  name: string;
  kind: string;
  content: string;
}

interface CandidateContact {
  id: string;
  name: string;
  status: string | null;
  followupCount: number;
  contactEmail: { primaryEmail: string | null } | null;
  meta: { greeting: string | null; paused: boolean; bounce: { kind: string } | null } | null;
  isAutoHandled: boolean;
}

interface Decision {
  companyId: string;
  name: string;
  email: string | null;
  status: string | null;
  followupCount: number;
  eligible: boolean;
  reason: ExclusionReason | null;
  autoHandledOff: boolean;
  greetingPreview: string | null;
}

interface Preview {
  companyId: string;
  companyName: string;
  email: string | null;
  greeting: string;
  subject: string;
  body: string;
}

export interface CampaignDraft {
  _id: string;
  name: string;
  subject: string;
  body: string;
  blockIds: string[];
  targetCompanyIds: string[];
}

export interface CampaignSettingsHint {
  dailyCap: number;
  sendDays: SendDay[];
  blackouts: Blackout[];
  /** Mails déjà programmés (hors tests), qui partiront avant la campagne. */
  pendingAhead: number;
}

export function CampaignComposer({
  campaign,
  blocks,
  settingsHint,
  initialStep,
}: {
  campaign: CampaignDraft;
  blocks: Block[];
  settingsHint: CampaignSettingsHint;
  initialStep: CampaignStep;
}) {
  const { confirm } = useFeedback();
  const router = useRouter();
  const [name, setName] = React.useState(campaign.name);
  const [subject, setSubject] = React.useState(campaign.subject);
  const [body, setBody] = React.useState(campaign.body);
  const [selectedBlockIds, setSelectedBlockIds] = React.useState<string[]>(campaign.blockIds);
  const [selectedTargets, setSelectedTargets] = React.useState<string[]>(campaign.targetCompanyIds);
  const [savingMsg, setSavingMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Cible loader — les deux statuts autorisés (§6.4) peuvent être combinés.
  const [includeProspects, setIncludeProspects] = React.useState(true);
  const [includeClients, setIncludeClients] = React.useState(false);
  const [candidates, setCandidates] = React.useState<CandidateContact[]>([]);
  const [loadingCandidates, setLoadingCandidates] = React.useState(false);
  const [decisions, setDecisions] = React.useState<Map<string, Decision>>(new Map());

  const [previews, setPreviews] = React.useState<Preview[] | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [enqueueing, setEnqueueing] = React.useState(false);
  const [enqueueReport, setEnqueueReport] = React.useState<{
    candidates: number;
    enqueued: number;
    duplicates: number;
    noEmail: number;
    notFound: number;
    excluded: number;
    excludedByReason: Record<string, number>;
    errors: number;
  } | null>(null);

  const dirty =
    name !== campaign.name ||
    subject !== campaign.subject ||
    body !== campaign.body ||
    !sameSet(selectedBlockIds, campaign.blockIds) ||
    !sameSet(selectedTargets, campaign.targetCompanyIds);

  async function save() {
    setSavingMsg("Enregistrement…");
    setError(null);
    const r = await fetch(`/api/mailing/campaigns/${campaign._id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        subject,
        body,
        blockIds: selectedBlockIds,
        targetCompanyIds: selectedTargets,
      }),
    });
    if (!r.ok) {
      setError(`Enregistrement échoué (${r.status}).`);
      setSavingMsg(null);
      return;
    }
    setSavingMsg("Enregistré.");
    setTimeout(() => setSavingMsg(null), 1500);
    router.refresh();
  }

  async function loadCandidates() {
    if (!includeProspects && !includeClients) return;
    setLoadingCandidates(true);
    try {
      const statuses: Array<"PROSPECT" | "CLIENT"> = [];
      if (includeProspects) statuses.push("PROSPECT");
      if (includeClients) statuses.push("CLIENT");

      const pages = await Promise.all(
        statuses.map((s) =>
          fetch(`/api/mailing/contacts?status=${s}&limit=500`).then((r) => r.json()),
        ),
      );
      const merged: CandidateContact[] = [];
      const seen = new Set<string>();
      for (const p of pages) {
        for (const c of (p.contacts ?? []) as CandidateContact[]) {
          if (seen.has(c.id)) continue;
          seen.add(c.id);
          // Pré-filtre PROSPECT < 3 relances : allège la liste (l'API audience
          // les rejetterait aussi). Les CLIENTS passent tels quels.
          if (c.status === "PROSPECT" && c.followupCount < 3) continue;
          merged.push(c);
        }
      }
      setCandidates(merged);
      await refreshDecisions(merged.map((c) => c.id));
    } finally {
      setLoadingCandidates(false);
    }
  }

  async function refreshDecisions(ids: string[]) {
    if (ids.length === 0) {
      setDecisions(new Map());
      return;
    }
    const r = await fetch(`/api/mailing/campaigns/${campaign._id}/audience`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ candidateIds: ids }),
    });
    const data = await r.json();
    const m = new Map<string, Decision>();
    for (const d of (data.decisions ?? []) as Decision[]) m.set(d.companyId, d);
    setDecisions(m);
  }

  function toggleTarget(id: string) {
    setSelectedTargets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  const eligibleCandidateIds = React.useMemo(() => {
    const out: string[] = [];
    for (const c of candidates) {
      const d = decisions.get(c.id);
      // Pas de decision = on ne sait pas → considéré non-éligible. L'audience
      // API garantit désormais une decision par id demandé ; ce garde-fou
      // couvre les cas de fetch en erreur côté composer.
      if (d?.eligible) out.push(c.id);
    }
    return out;
  }, [candidates, decisions]);

  const allEligibleChecked =
    eligibleCandidateIds.length > 0 &&
    eligibleCandidateIds.every((id) => selectedTargets.includes(id));

  function toggleAllEligible() {
    if (allEligibleChecked) {
      const drop = new Set(eligibleCandidateIds);
      setSelectedTargets((prev) => prev.filter((id) => !drop.has(id)));
    } else {
      setSelectedTargets((prev) => {
        const merged = new Set(prev);
        for (const id of eligibleCandidateIds) merged.add(id);
        return Array.from(merged);
      });
    }
  }

  async function requestPreview() {
    if (dirty) {
      setError("Enregistre d'abord avant l'aperçu.");
      return;
    }
    setLoadingPreview(true);
    setPreviews(null);
    setError(null);
    try {
      const r = await fetch(`/api/mailing/campaigns/${campaign._id}/preview`, {
        method: "POST",
      });
      const data = await r.json();
      setPreviews((data.previews ?? []) as Preview[]);
      if ((data.previews ?? []).length === 0) {
        setError("Aucun destinataire éligible — vérifie ta sélection.");
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  async function doEnqueue() {
    if (dirty) {
      setError("Enregistre d'abord la campagne avant de la programmer.");
      return;
    }
    const ok = await confirm({
      title: "Programmer la campagne ?",
      message: `${selectedTargets.length} contact(s) sélectionné(s). Chaque contact est revérifié au moment de programmer ; la campagne ne sera plus modifiable.`,
      confirmLabel: "Programmer la campagne",
    });
    if (!ok) return;
    setEnqueueing(true);
    setError(null);
    setEnqueueReport(null);
    try {
      const r = await fetch(`/api/mailing/campaigns/${campaign._id}/enqueue`, {
        method: "POST",
      });
      const data = await r.json();
      if (!r.ok) {
        setError(`Programmation refusée : ${data.error ?? r.status}`);
        return;
      }
      setEnqueueReport({
        candidates: data.candidates ?? 0,
        enqueued: data.enqueued ?? 0,
        duplicates: data.duplicates ?? 0,
        noEmail: data.skipped?.noEmail ?? 0,
        notFound: data.skipped?.notFound ?? 0,
        excluded: data.skipped?.excluded ?? 0,
        excludedByReason: data.skipped?.excludedByReason ?? {},
        errors: data.skipped?.errors ?? 0,
      });
      // Refresh sans redirection : l'utilisateur voit le rapport et navigue
      // via le lien "Voir la campagne" affiché dans l'alerte.
      router.refresh();
    } finally {
      setEnqueueing(false);
    }
  }

  const eligibleCount = React.useMemo(() => {
    let n = 0;
    for (const id of selectedTargets) {
      const d = decisions.get(id);
      if (d?.eligible) n++;
    }
    return n;
  }, [selectedTargets, decisions]);

  const noEmailInSelection = React.useMemo(() => {
    let n = 0;
    for (const id of selectedTargets) {
      const d = decisions.get(id);
      if (d?.eligible && !d.email) n++;
    }
    return n;
  }, [selectedTargets, decisions]);

  const excludedInSelection = selectedTargets.length - eligibleCount;
  const sendableCount = eligibleCount - noEmailInSelection;
  const estimate = React.useMemo(
    () =>
      estimateCampaign({
        count: sendableCount,
        ahead: settingsHint.pendingAhead,
        dailyCap: settingsHint.dailyCap,
        sendDays: settingsHint.sendDays,
        blackouts: settingsHint.blackouts,
        now: new Date(),
      }),
    [sendableCount, settingsHint],
  );

  // Exclus de la sélection, regroupés par motif (étape 3).
  const excludedByReason = React.useMemo(() => {
    const out = new Map<string, number>();
    for (const id of selectedTargets) {
      const d = decisions.get(id);
      if (!d || d.eligible) continue;
      const label = d.reason ? EXCLUSION_LABELS[d.reason] : "décision indisponible";
      out.set(label, (out.get(label) ?? 0) + 1);
    }
    return out;
  }, [selectedTargets, decisions]);

  const [step, setStep] = React.useState<CampaignStep>(initialStep);
  React.useEffect(() => {
    window.history.replaceState(null, "", `/mailing/campaigns/${campaign._id}?etape=${step}`);
  }, [step, campaign._id]);

  const messageOk = name.trim().length > 0 && subject.trim().length > 0 && body.trim().length > 0;

  async function goVerify() {
    if (dirty) await save();
    setStep("verifier");
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      <header className="space-y-3">
        <h1 className="text-xl font-semibold">{name || "Nouvelle campagne"}</h1>
        <nav aria-label="Étapes de la campagne" className="flex flex-wrap items-center gap-2 text-sm">
          {CAMPAIGN_STEPS.map((s, i) => (
            <React.Fragment key={s}>
              {i > 0 ? <span className="text-fg-muted" aria-hidden>──</span> : null}
              <button
                type="button"
                onClick={() => (s === "verifier" ? void goVerify() : setStep(s))}
                disabled={(s !== "message" && !messageOk) || (s === "verifier" && sendableCount === 0)}
                aria-current={step === s ? "step" : undefined}
                className={
                  step === s
                    ? "rounded-md border border-accent bg-accent/15 px-3 py-1.5 font-medium"
                    : "rounded-md border border-border px-3 py-1.5 text-fg-muted hover:text-fg disabled:opacity-40"
                }
              >
                {i + 1}. {CAMPAIGN_STEP_LABEL[s]}
              </button>
            </React.Fragment>
          ))}
          <span className="ml-auto text-xs text-fg-muted">
            {dirty ? <span className="text-accent">● non enregistré</span> : savingMsg ?? "Brouillon enregistré"}
          </span>
        </nav>
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {enqueueReport ? (
        <Alert tone="info">
          <div className="space-y-1">
            <div className="font-semibold">
              Campagne programmée — {enqueueReport.enqueued + enqueueReport.duplicates} mail(s) programmé(s) sur {enqueueReport.candidates}{" "}
              école(s) sélectionnée(s).
            </div>
            <ul className="text-xs font-mono space-y-0.5">
              <li>· {enqueueReport.enqueued} nouveau(x)</li>
              <li>· {enqueueReport.duplicates} déjà programmé(s) (doublons ignorés)</li>
              <li>· {enqueueReport.noEmail} sans email</li>
              <li>· {enqueueReport.notFound} introuvable(s) dans Twenty</li>
              <li>· {enqueueReport.excluded} exclu(s) :</li>
              {Object.entries(enqueueReport.excludedByReason).map(([reason, n]) => (
                <li key={reason} className="pl-4">
                  — {n} {EXCLUSION_LABELS[reason as keyof typeof EXCLUSION_LABELS] ?? reason}
                </li>
              ))}
              <li>· {enqueueReport.errors} erreur(s) technique(s)</li>
            </ul>
            <div className="pt-2">
              <a href={`/mailing/campaigns/${campaign._id}`} className="text-accent hover:underline">
                Suivre la campagne →
              </a>
            </div>
          </div>
        </Alert>
      ) : null}

      {step === "message" ? (
        <Card className="p-5 space-y-4">
          <h2 className="font-medium">Le message</h2>
          <p className="text-xs text-fg-muted -mt-2">
            Le même message pour toutes les écoles, envoyé dans un nouveau fil (pas en réponse à la séquence). La salutation de
            chaque école et la signature sont ajoutées automatiquement.
          </p>
          <Field label="Nom de la campagne (interne)" hint="Visible seulement par toi, ex. « Rentrée 2027 – offre BTS ».">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Objet">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Message" hint={`${body.length} caractères · texte brut`}>
            <Textarea rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <Field label="Blocs ajoutés à la fin, dans l'ordre">
            <div className="flex flex-wrap gap-3">
              {blocks.length === 0 ? <span className="text-xs text-fg-muted">Aucun bloc défini (page Séquence).</span> : null}
              {blocks.map((b) => (
                <Checkbox
                  key={b._id}
                  checked={selectedBlockIds.includes(b._id)}
                  onChange={(e) =>
                    setSelectedBlockIds((prev) => (e.target.checked ? [...prev, b._id] : prev.filter((x) => x !== b._id)))
                  }
                  label={b.name}
                />
              ))}
            </div>
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button onClick={() => void save()} disabled={!dirty}>
              Enregistrer le brouillon
            </Button>
            <Button variant="primary" onClick={() => setStep("destinataires")} disabled={!messageOk}>
              Suivant : destinataires →
            </Button>
          </div>
        </Card>
      ) : null}

      {step === "destinataires" ? (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">Les destinataires</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Checkbox
                checked={includeProspects}
                onChange={(e) => setIncludeProspects(e.target.checked)}
                label="Prospects ayant reçu toute la séquence"
              />
              <Checkbox checked={includeClients} onChange={(e) => setIncludeClients(e.target.checked)} label="Clients" />
              <Button size="sm" onClick={() => void loadCandidates()} disabled={loadingCandidates || (!includeProspects && !includeClients)}>
                {loadingCandidates ? "Chargement…" : candidates.length > 0 ? "Recharger la liste" : "Charger la liste"}
              </Button>
            </div>
          </div>

          {candidates.length > 0 ? (
            <div className="border border-border rounded-md">
              <div className="flex items-center gap-3 px-3 py-2 text-xs text-fg-muted bg-surface-2/40 border-b border-border">
                <Checkbox
                  checked={allEligibleChecked}
                  disabled={eligibleCandidateIds.length === 0}
                  onChange={toggleAllEligible}
                  label={`Tout cocher (${eligibleCandidateIds.length} possibles sur ${candidates.length})`}
                />
              </div>
              <div className="max-h-96 overflow-auto divide-y divide-border">
                {candidates.map((c) => {
                  const d = decisions.get(c.id);
                  const excluded = d ? !d.eligible : true;
                  const checked = selectedTargets.includes(c.id);
                  return (
                    <label key={c.id} className={cnRow(excluded, checked)}>
                      <input
                        type="checkbox"
                        disabled={excluded}
                        checked={checked && !excluded}
                        onChange={() => !excluded && toggleTarget(c.id)}
                        className="w-4 h-4 accent-accent disabled:opacity-30"
                        aria-label={`Inclure ${c.name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{c.name}</div>
                        <div className="text-xs text-fg-muted font-mono truncate">
                          {c.contactEmail?.primaryEmail ?? "— sans email —"} · {c.status === "CLIENT" ? "client" : `${c.followupCount} mails reçus`}
                        </div>
                      </div>
                      {excluded && d?.reason ? (
                        <Badge tone="failed">{EXCLUSION_LABELS[d.reason]}</Badge>
                      ) : excluded && !d ? (
                        <Badge tone="failed">Vérification impossible — recharger</Badge>
                      ) : !c.contactEmail?.primaryEmail ? (
                        <Badge tone="failed">Sans email — sera ignoré</Badge>
                      ) : d?.autoHandledOff ? (
                        <Badge tone="accent">{AUTO_HANDLED_OFF_LABEL}</Badge>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-fg-muted">
              Charge la liste pour choisir les écoles. Sont exclus d&apos;office : les partenaires, les prospects encore dans la
              séquence, les contacts suspendus, les adresses invalides, « Ne plus contacter » et les écoles ayant déjà reçu
              cette campagne.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
            <div className="text-sm text-fg-muted">
              <span className="font-mono text-fg">{selectedTargets.length}</span> cochée(s) ·{" "}
              <span className="font-mono text-published">{sendableCount}</span> recevront le mail
              {noEmailInSelection + excludedInSelection > 0 ? (
                <>
                  {" "}
                  · <span className="font-mono text-failed">{noEmailInSelection + excludedInSelection}</span> écartée(s)
                </>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setStep("message")}>
                ← Message
              </Button>
              <Button variant="primary" onClick={() => void goVerify()} disabled={sendableCount === 0}>
                Suivant : vérifier →
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {step === "verifier" ? (
        <Card className="p-5 space-y-4">
          <h2 className="font-medium">Vérifier et programmer</h2>
          <div className="space-y-2 text-sm">
            <p>
              « <b>{name}</b> » · <span className="font-mono">{sendableCount}</span> école{sendableCount > 1 ? "s" : ""}
            </p>
            <p>
              <span aria-hidden>⏱ </span>
              {estimate.start && estimate.end ? (
                <>
                  Estimation : du <b>{estimate.start.setLocale("fr").toFormat("ccc d LLL")}</b> au{" "}
                  <b>{estimate.end.setLocale("fr").toFormat("ccc d LLL")}</b> ({estimate.sendDays} jour
                  {estimate.sendDays > 1 ? "s" : ""} d&apos;envoi), à {settingsHint.dailyCap} mails par jour maximum, après{" "}
                  {settingsHint.pendingAhead} mail{settingsHint.pendingAhead > 1 ? "s" : ""} déjà programmé
                  {settingsHint.pendingAhead > 1 ? "s" : ""}.
                </>
              ) : (
                <>Estimation impossible : aucune heure d&apos;envoi configurée (page Séquence).</>
              )}
            </p>
            <p className="text-xs text-fg-muted">
              C&apos;est un minimum : les relances et premiers mails de la séquence, programmés chaque matin, passent avant les
              campagnes.
            </p>
            {excludedByReason.size > 0 || noEmailInSelection > 0 ? (
              <p className="text-failed">
                <span aria-hidden>⚠ </span>
                {noEmailInSelection + excludedInSelection} école(s) cochée(s) ne recevront pas le mail :{" "}
                {[...excludedByReason.entries()].map(([label, n]) => `${n} ${label.toLowerCase()}`).concat(noEmailInSelection > 0 ? [`${noEmailInSelection} sans email`] : []).join(", ")}.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void requestPreview()} disabled={loadingPreview || dirty}>
              {loadingPreview ? "Rendu…" : "Aperçu sur 3 écoles"}
            </Button>
            <a href={`/mailing/test?campagne=${campaign._id}`}>
              <Button disabled={dirty}>M&apos;envoyer un test</Button>
            </a>
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={() => setStep("destinataires")}>
                ← Destinataires
              </Button>
              <Button variant="primary" onClick={() => void doEnqueue()} disabled={enqueueing || sendableCount === 0 || dirty}>
                {enqueueing ? "Programmation…" : `Programmer la campagne (${sendableCount})`}
              </Button>
            </div>
          </div>

          {previews && previews.length > 0 ? (
            <div className="space-y-3">
              {previews.map((p, i) => (
                <div key={i} className="border border-border rounded-md p-3 bg-surface-2/40">
                  <div className="text-xs font-mono text-fg-muted mb-2">
                    → {p.companyName} · {p.email}
                  </div>
                  <div className="text-sm font-semibold mb-2">Objet : {p.subject}</div>
                  <pre className="whitespace-pre-wrap text-sm font-sans leading-relaxed">{p.body}</pre>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

function cnRow(excluded: boolean, checked: boolean): string {
  const base = "flex items-center gap-3 px-3 py-2 text-sm cursor-pointer";
  if (excluded) return `${base} opacity-50 bg-failed/5 cursor-not-allowed`;
  if (checked) return `${base} bg-accent/5`;
  return base;
}
