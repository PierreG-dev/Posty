import type * as React from "react";
import { Badge, Card } from "@/modules/shared/ui/primitives";
import { formatParis } from "@/modules/shared/luxon";
import type { MailLogEntry } from "@/modules/mailing/domain/mail-log";
import { mailKindLabel } from "@/modules/mailing/domain/labels";

// Onglet « Envoyés » de /mailing/envois : mail_log, ce qui est RÉELLEMENT
// parti (source du quota).
export function LogList({
  items,
  campaignNames,
  empty,
}: {
  items: MailLogEntry[];
  campaignNames: Record<string, string>;
  empty?: React.ReactNode;
}) {
  if (items.length === 0) {
    return <Card className="p-8 text-center text-sm text-fg-muted space-y-2">{empty ?? "Aucun envoi ne correspond."}</Card>;
  }
  return (
    <Card className="divide-y divide-border">
      {items.map((l) => (
        <div key={l._id} className="px-4 py-3 flex items-start gap-4 min-w-0">
          <div className="w-32 shrink-0 font-mono text-xs text-fg-muted pt-0.5">{formatParis(l.sentAt, "dd/LL/yyyy HH:mm")}</div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-fg-muted">
                {mailKindLabel(l.kind, l.sequenceStep, l.campaignId ? campaignNames[l.campaignId] : null)}
              </span>
              {l.test ? <Badge tone="accent">test</Badge> : null}
              {l.dryRun ? (
                <Badge tone="queued">
                  <span title="dryRun">simulé</span>
                </Badge>
              ) : null}
              {!l.dryRun && !l.imapArchived ? (
                <Badge tone="failed">
                  <span title="Copie absente du dossier IMAP d'archivage">non archivé</span>
                </Badge>
              ) : null}
            </div>
            <div className="text-sm truncate">{l.subject}</div>
          </div>
          <div className="text-right shrink-0 min-w-0 max-w-[16rem]">
            <div className="font-mono text-xs truncate">{l.toEmail}</div>
            <div className="font-mono text-[10px] text-fg-muted truncate" title={l.messageId}>
              {l.messageId}
            </div>
          </div>
        </div>
      ))}
    </Card>
  );
}
