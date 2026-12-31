"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Textarea } from "@/modules/shared/ui/primitives";
import { EXCLUSION_LABELS, AUTO_HANDLED_OFF_LABEL } from "@/modules/mailing/services/campaigns-audience";
import type { ExclusionReason } from "@/modules/mailing/domain/campaigns";
import { formatParis } from "@/modules/shared/luxon";
import { useFeedback } from "@/modules/shared/ui/feedback";

// Composer d'une campagne : sujet, corps, blocs, cibles, aperçu, mise en file.
//
// Simplifications de conception :
//   - Un seul écran, sections dépliables. Les données passent d'une section à
//     la suivante sans routage : évite le pattern « brouillon multi-étapes »
//     qui casse à la moindre erreur.
//   - Édition libre tant que status === 'draft'. Une fois queued, l'écran de
//     tracking prend le relais (voir /mailing/campaigns/[id]).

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
  sendDaysPerWeek: number;
}

export function CampaignComposer({
  campaign,
  blocks,
  settingsHint,
}: {
  campaign: CampaignDraft;
  blocks: Block[];
  settingsHint: CampaignSettingsHint;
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
  const endEstimate = estimateEnd(sendableCount, settingsHint);

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {enqueueReport ? (
        <Alert tone="info">
          <div className="space-y-1">
            <div className="font-semibold">
              Campagne programmée — {enqueueReport.enqueued + enqueueReport.duplicates} entrée(s) présente(s) sur {enqueueReport.candidates} sélectionnée(s).
            </div>
            <ul className="text-xs font-mono space-y-0.5">
              <li>· {enqueueReport.enqueued} nouvelle(s) entrée(s)</li>
              <li>· {enqueueReport.duplicates} déjà programmé(s) (doublons ignorés)</li>
              <li>· {enqueueReport.noEmail} sans email primaire</li>
              <li>· {enqueueReport.notFound} introuvable(s) côté Twenty</li>
              <li>· {enqueueReport.excluded} exclu(s) par l'audience :</li>
              {Object.entries(enqueueReport.excludedByReason).map(([reason, n]) => (
                <li key={reason} className="pl-4">
                  — {n} {EXCLUSION_LABELS[reason as keyof typeof EXCLUSION_LABELS] ?? reason}
                </li>
              ))}
              <li>· {enqueueReport.errors} erreur(s) technique(s)</li>
            </ul>
            <div className="pt-2">
              <a href={`/mailing/campaigns/${campaign._id}`} className="text-accent hover:underline">
                Voir la campagne →
              </a>
            </div>
          </div>
        </Alert>
      ) : null}

      {/* 1. Composition */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">1. Composition</h2>
        <Field label="Nom interne">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Sujet (nouveau fil — pas de Re:)">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Corps — identique pour tous" hint={`${body.length} caractères · texte brut`}>
          <Textarea rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <Field label="Blocs à joindre — dans l'ordre">
          <div className="flex flex-wrap gap-3">
            {blocks.length === 0 ? (
              <span className="text-xs text-fg-muted">Aucun bloc défini.</span>
            ) : null}
            {blocks.map((b) => (
              <Checkbox
                key={b._id}
                checked={selectedBlockIds.includes(b._id)}
                onChange={(e) =>
                  setSelectedBlockIds((prev) =>
                    e.target.checked ? [...prev, b._id] : prev.filter((x) => x !== b._id),
                  )
                }
                label={
                  <span>
                    {b.name}{" "}
                    <span className="text-xs font-mono text-fg-muted">({b.kind})</span>
                  </span>
                }
              />
            ))}
          </div>
        </Field>
      </Card>

      {/* 2. Cibles */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">2. Cibles</h2>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={includeProspects}
                onChange={(e) => setIncludeProspects(e.target.checked)}
                className="w-3.5 h-3.5 accent-accent"
              />
              PROSPECT (followup ≥ 3)
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={includeClients}
                onChange={(e) => setIncludeClients(e.target.checked)}
                className="w-3.5 h-3.5 accent-accent"
              />
              CLIENT
            </label>
            <Button
              size="sm"
              onClick={loadCandidates}
              disabled={loadingCandidates || (!includeProspects && !includeClients)}
            >
              {loadingCandidates ? "Chargement…" : "Charger"}
            </Button>
          </div>
        </div>

        {candidates.length > 0 ? (
          <div className="border border-border rounded-md">
            <div className="flex items-center gap-3 px-3 py-2 text-xs text-fg-muted bg-surface-2/40 border-b border-border">
              <input
                type="checkbox"
                checked={allEligibleChecked}
                disabled={eligibleCandidateIds.length === 0}
                onChange={toggleAllEligible}
                className="w-4 h-4 accent-accent disabled:opacity-30"
              />
              <span>
                Tout cocher les éligibles ({eligibleCandidateIds.length} sur {candidates.length})
              </span>
            </div>
            <div className="max-h-96 overflow-auto divide-y divide-border">
            {candidates.map((c) => {
              const d = decisions.get(c.id);
              // Cohérent avec `eligibleCandidateIds` : sans decision, on
              // considère exclu (impossible de vérifier).
              const excluded = d ? !d.eligible : true;
              const checked = selectedTargets.includes(c.id);
              return (
                <div
                  key={c.id}
                  className={cnRow(excluded, checked)}
                >
                  <input
                    type="checkbox"
                    disabled={excluded}
                    checked={checked && !excluded}
                    onChange={() => !excluded && toggleTarget(c.id)}
                    className="w-4 h-4 accent-accent disabled:opacity-30"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs text-fg-muted font-mono truncate">
                      {c.contactEmail?.primaryEmail ?? "— sans email —"} · {c.status ?? "?"} · followup {c.followupCount}
                    </div>
                  </div>
                  {excluded && d?.reason ? (
                    <Badge tone="failed">{EXCLUSION_LABELS[d.reason]}</Badge>
                  ) : excluded && !d ? (
                    <Badge tone="failed">Décision indisponible — recharge</Badge>
                  ) : !c.contactEmail?.primaryEmail ? (
                    <Badge tone="failed">Sans email — sera ignoré</Badge>
                  ) : d?.autoHandledOff ? (
                    <Badge tone="accent">{AUTO_HANDLED_OFF_LABEL}</Badge>
                  ) : null}
                </div>
              );
            })}
            </div>
          </div>
        ) : (
          <p className="text-xs text-fg-muted">
            Charge une liste pour cocher les cibles. Les exclusions
            (partenaires, contacts suspendus, adresses invalides, envois suspendus, déjà destinataires) sont
            appliquées automatiquement et non contournables.
          </p>
        )}

        <div className="text-sm text-fg-muted">
          <span className="font-mono">{selectedTargets.length}</span> sélectionné(s) ·{" "}
          <span className="font-mono text-published">{sendableCount}</span> envoyable(s)
          {noEmailInSelection > 0 ? (
            <>
              {" "}·{" "}
              <span className="font-mono text-failed">{noEmailInSelection}</span> sans email
            </>
          ) : null}
          {excludedInSelection > 0 ? (
            <>
              {" "}·{" "}
              <span className="font-mono text-failed">{excludedInSelection}</span> à écarter
            </>
          ) : null}
        </div>
      </Card>

      {/* 3. Enregistrer / Prévisualiser / Mettre en file */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">3. Aperçu et programmation</h2>

        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={!dirty}>
            {dirty ? "Enregistrer" : "Enregistré"}
          </Button>
          <Button onClick={requestPreview} disabled={loadingPreview}>
            {loadingPreview ? "Rendu…" : "Aperçu sur 3 destinataires"}
          </Button>
          <Button
            variant="primary"
            onClick={doEnqueue}
            disabled={enqueueing || sendableCount === 0}
          >
            {enqueueing ? "Programmation…" : `Programmer la campagne (${sendableCount})`}
          </Button>
          {savingMsg ? <span className="text-xs text-fg-muted">{savingMsg}</span> : null}
        </div>

        <div className="text-xs text-fg-muted font-mono">
          {sendableCount > 0 ? (
            <>
              {sendableCount} contacts · ~{settingsHint.dailyCap} par créneau max ·
              fin estimée {endEstimate ?? "—"}
            </>
          ) : (
            "Sélectionne des cibles envoyables pour estimer la durée."
          )}
        </div>

        {previews && previews.length > 0 ? (
          <div className="space-y-3">
            {previews.map((p, i) => (
              <div key={i} className="border border-border rounded-md p-3 bg-surface-2/40">
                <div className="text-xs font-mono text-fg-muted mb-2">
                  → {p.companyName} · {p.email}
                </div>
                <div className="text-sm font-semibold mb-2">Sujet : {p.subject}</div>
                <pre className="whitespace-pre-wrap text-sm font-sans leading-relaxed">
                  {p.body}
                </pre>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

function cnRow(excluded: boolean, checked: boolean): string {
  const base = "flex items-center gap-3 px-3 py-2 text-sm";
  if (excluded) return `${base} opacity-50 bg-failed/5`;
  if (checked) return `${base} bg-accent/5`;
  return base;
}

/**
 * Estimation grossière : `dailyCap` par jour d'envoi, campagnes derrière. On
 * ne modélise pas la contention avec la séquence auto — l'estimation est un
 * plancher, pas une garantie. Voir point ouvert 4 du plan.
 */
function estimateEnd(count: number, hint: CampaignSettingsHint): string | null {
  if (count <= 0) return null;
  const perWeek = Math.max(1, hint.dailyCap * Math.max(1, hint.sendDaysPerWeek));
  const weeks = Math.ceil(count / perWeek);
  const end = new Date();
  end.setDate(end.getDate() + weeks * 7);
  return formatParis(end, "dd/LL/yyyy");
}
