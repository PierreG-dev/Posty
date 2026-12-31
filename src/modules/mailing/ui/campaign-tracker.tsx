"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Badge, Button, Card } from "@/modules/shared/ui/primitives";
import type { CampaignStatus, CampaignStats } from "@/modules/mailing/domain/campaigns";
import { EXCLUSION_LABELS } from "@/modules/mailing/services/campaigns-audience";
import type { ExclusionReason } from "@/modules/mailing/domain/campaigns";
import { formatParis } from "@/modules/shared/luxon";
import { useFeedback } from "@/modules/shared/ui/feedback";

interface Props {
  campaign: {
    _id: string;
    name: string;
    subject: string;
    body: string;
    blocks: Array<{ _id: string; name: string; kind: string; content: string }>;
    status: CampaignStatus;
    stats: CampaignStats;
    queuedAt: string | null;
    completedAt: string | null;
    targetCount: number;
    enqueueReport: {
      candidates: number;
      enqueued: number;
      duplicates: number;
      noEmail: number;
      notFound?: number;
      excluded?: number;
      excludedByReason?: Record<string, number>;
      ineligible?: number;
      errors: number;
      at: string;
    } | null;
  };
}

const STATUS_TONE: Record<CampaignStatus, "draft" | "queued" | "scheduled" | "published" | "failed"> = {
  draft: "draft",
  queued: "queued",
  sending: "scheduled",
  done: "published",
  cancelled: "failed",
};

const STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: "brouillon",
  queued: "programmée",
  sending: "en cours",
  done: "terminée",
  cancelled: "annulée",
};

export function CampaignTracker({ campaign }: Props) {
  const { confirm } = useFeedback();
  const router = useRouter();
  const [cancelling, setCancelling] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const canCancel = campaign.status === "queued" || campaign.status === "sending";

  async function doCancel() {
    const ok = await confirm({
      title: "Annuler la campagne ?",
      message: "Les envois restants sont annulés. Les mails déjà partis ne peuvent pas être rappelés.",
      confirmLabel: "Annuler la campagne",
      cancelLabel: "Garder",
      danger: true,
    });
    if (!ok) return;
    setCancelling(true);
    setError(null);
    try {
      const r = await fetch(`/api/mailing/campaigns/${campaign._id}/cancel`, {
        method: "POST",
      });
      if (!r.ok) {
        const data = await r.json().catch(() => null);
        setError(`Annulation refusée : ${data?.error ?? r.status}`);
        return;
      }
      router.refresh();
    } finally {
      setCancelling(false);
    }
  }

  const { stats } = campaign;
  const remaining = stats.enqueued;
  const progress = stats.total > 0 ? Math.round((stats.sent / stats.total) * 100) : 0;

  return (
    <div className="p-8 space-y-6 max-w-4xl">
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <header className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-semibold">{campaign.name}</h1>
            <Badge tone={STATUS_TONE[campaign.status]}>{STATUS_LABEL[campaign.status]}</Badge>
          </div>
          <p className="text-sm text-fg-muted">Sujet : {campaign.subject}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/mailing/campaigns">
            <Button variant="ghost">Retour</Button>
          </Link>
          {canCancel ? (
            <Button variant="danger" onClick={doCancel} disabled={cancelling}>
              {cancelling ? "Annulation…" : "Annuler les envois restants"}
            </Button>
          ) : null}
        </div>
      </header>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between text-sm">
          <div>
            <span className="font-mono text-2xl">{stats.sent}</span>
            <span className="text-fg-muted ml-2">/ {stats.total} envoyés</span>
          </div>
          <div className="text-fg-muted font-mono text-sm">{progress}%</div>
        </div>
        <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="grid grid-cols-4 gap-4 text-sm">
          <StatCell label="Programmés" value={remaining} />
          <StatCell label="Envoyés" value={stats.sent} />
          <StatCell label="Annulés" value={stats.cancelled} tone={stats.cancelled > 0 ? "muted" : undefined} />
          <StatCell label="Échecs" value={stats.failed} tone={stats.failed > 0 ? "failed" : undefined} />
        </div>
      </Card>

      {campaign.enqueueReport ? (
        <Card className="p-5 space-y-2 text-sm">
          <h2 className="text-sm font-semibold">Rapport de programmation</h2>
          <div className="text-xs text-fg-muted">
            Le {formatParis(new Date(campaign.enqueueReport.at), "dd/LL/yyyy HH:mm")} — sélection {campaign.enqueueReport.candidates}, programmés {campaign.enqueueReport.enqueued + campaign.enqueueReport.duplicates}.
          </div>
          <ul className="text-xs font-mono space-y-0.5 text-fg-muted">
            <li>· <span className="text-fg">{campaign.enqueueReport.enqueued}</span> nouvelle(s) entrée(s)</li>
            <li>· <span className="text-fg">{campaign.enqueueReport.duplicates}</span> déjà programmé(s) (doublons ignorés)</li>
            <li>· <span className="text-fg">{campaign.enqueueReport.noEmail}</span> sans email primaire</li>
            {typeof campaign.enqueueReport.notFound === "number" ? (
              <li>· <span className="text-fg">{campaign.enqueueReport.notFound}</span> introuvable(s) côté Twenty (getCompany null ou erreur réseau)</li>
            ) : null}
            {typeof campaign.enqueueReport.excluded === "number" ? (
              <>
                <li>· <span className="text-fg">{campaign.enqueueReport.excluded}</span> exclu(s) par l'audience :</li>
                {campaign.enqueueReport.excludedByReason
                  ? Object.entries(campaign.enqueueReport.excludedByReason).map(([reason, n]) => (
                      <li key={reason} className="pl-4">
                        — <span className="text-fg">{n}</span>{" "}
                        {EXCLUSION_LABELS[reason as ExclusionReason] ?? reason}
                      </li>
                    ))
                  : null}
              </>
            ) : typeof campaign.enqueueReport.ineligible === "number" ? (
              <li>· <span className="text-fg">{campaign.enqueueReport.ineligible}</span> inéligible(s) au serveur (rapport ancien — pas de ventilation par motif)</li>
            ) : null}
            <li>· <span className="text-fg">{campaign.enqueueReport.errors}</span> erreur(s) technique(s)</li>
          </ul>
        </Card>
      ) : null}

      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">Contenu envoyé</h2>
        <div className="text-xs text-fg-muted">
          Lecture seule — la campagne est figée une fois programmée.
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-fg-muted mb-1">Sujet</div>
          <div className="text-sm">{campaign.subject}</div>
        </div>
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-fg-muted mb-1">Corps</div>
          <pre className="whitespace-pre-wrap text-sm font-sans leading-relaxed border border-border rounded-md p-3 bg-surface-2/40">
            {campaign.body}
          </pre>
        </div>
        {campaign.blocks.length > 0 ? (
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-fg-muted mb-1">
              Blocs joints ({campaign.blocks.length})
            </div>
            <div className="space-y-2">
              {campaign.blocks.map((b) => (
                <div key={b._id} className="border border-border rounded-md p-3 bg-surface-2/40">
                  <div className="text-xs font-mono text-fg-muted mb-2">
                    {b.name} <span className="opacity-60">({b.kind})</span>
                  </div>
                  <pre className="whitespace-pre-wrap text-sm font-sans leading-relaxed">
                    {b.content}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="p-5 space-y-2 text-sm text-fg-muted">
        <div>Cibles sélectionnées : <span className="font-mono">{campaign.targetCount}</span></div>
        <div>
          Programmée le :{" "}
          <span className="font-mono">
            {campaign.queuedAt ? formatParis(new Date(campaign.queuedAt), "dd/LL/yyyy HH:mm") : "—"}
          </span>
        </div>
        {campaign.completedAt ? (
          <div>
            Terminée :{" "}
            <span className="font-mono">
              {formatParis(new Date(campaign.completedAt), "dd/LL/yyyy HH:mm")}
            </span>
          </div>
        ) : null}
        <div className="pt-2">
          <Link href="/mailing/envois?type=campagne" className="text-accent hover:underline">
            Voir les mails de campagne programmés →
          </Link>
        </div>
      </Card>
    </div>
  );
}

function StatCell({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "muted" | "failed";
}) {
  const cls = tone === "failed" ? "text-failed" : tone === "muted" ? "text-fg-muted" : "text-fg";
  return (
    <div>
      <div className="text-xs font-mono uppercase tracking-wider text-fg-muted">{label}</div>
      <div className={`text-lg font-mono ${cls}`}>{value}</div>
    </div>
  );
}
