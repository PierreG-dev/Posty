import Link from "next/link";
import { BookOpenText } from "lucide-react";
import { Badge, Button, Card, Checkbox, Input, Select } from "@/modules/shared/ui/primitives";
import { formatParis } from "@/modules/shared/luxon";
import { listLogs } from "@/modules/mailing/repositories/mail-log-repo";
import { listCampaigns } from "@/modules/mailing/repositories/campaigns-repo";

export const metadata = { title: "Journal des envois" };

export const dynamic = "force-dynamic";

// Journal des envois (mail_log) : ce qui est RÉELLEMENT parti. La file
// (/mailing/queue) montre ce qui va partir ; ici, l'historique.

type SP = Record<string, string | undefined>;

const PAGE_SIZE = 50;

function parseKind(v: string | undefined): { kind?: "sequence" | "campaign"; step?: number } {
  if (v === "campaign") return { kind: "campaign" };
  if (v === "seq0" || v === "seq1" || v === "seq2") return { kind: "sequence", step: Number(v.slice(3)) };
  if (v === "sequence") return { kind: "sequence" };
  return {};
}

function hrefWith(sp: SP, patch: SP): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/mailing/log?${s}` : "/mailing/log";
}

export default async function MailingLogPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const { kind, step } = parseKind(sp.kind);
  const [res, campaigns] = await Promise.all([
    listLogs({
      kind,
      step,
      q: sp.q,
      includeTests: sp.tests === "1",
      includeDryRun: sp.dryrun === "1",
      notArchivedOnly: sp.unarchived === "1",
      page,
      pageSize: PAGE_SIZE,
    }),
    listCampaigns(),
  ]);
  const campaignName = new Map(campaigns.map((c) => [c._id, c.name]));
  const pages = Math.max(1, Math.ceil(res.total / PAGE_SIZE));

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <BookOpenText size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Journal des envois</h1>
        </div>
        <p className="text-sm text-fg-muted">
          Ce qui est réellement parti (source du quota). Ce qui doit partir est dans la{" "}
          <Link href="/mailing/queue" className="text-accent hover:underline">file</Link>.
        </p>
      </header>

      <form method="get" className="flex flex-wrap items-center gap-3">
        <Input name="q" aria-label="Rechercher par email ou sujet" defaultValue={sp.q ?? ""} placeholder="Email ou sujet…" className="max-w-xs" />
        <Select name="kind" aria-label="Type d'envoi" defaultValue={sp.kind ?? ""} className="w-48">
          <option value="">Tous les envois</option>
          <option value="sequence">Séquence (tous steps)</option>
          <option value="seq0">Step 0 — premier contact</option>
          <option value="seq1">Step 1 — relance</option>
          <option value="seq2">Step 2 — relance</option>
          <option value="campaign">Campagnes</option>
        </Select>
        <Checkbox name="unarchived" value="1" defaultChecked={sp.unarchived === "1"} label="Non archivés IMAP" />
        <Checkbox name="dryrun" value="1" defaultChecked={sp.dryrun === "1"} label="Inclure dryRun" />
        <Checkbox name="tests" value="1" defaultChecked={sp.tests === "1"} label="Inclure les tests" />
        <Button type="submit" size="sm">Filtrer</Button>
        <span className="ml-auto text-xs font-mono text-fg-muted">{res.total} envoi{res.total > 1 ? "s" : ""}</span>
      </form>

      {res.items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-fg-muted">Aucun envoi ne correspond.</Card>
      ) : (
        <Card className="divide-y divide-border">
          {res.items.map((l) => (
            <div key={l._id} className="px-4 py-3 flex items-start gap-4 min-w-0">
              <div className="w-32 shrink-0 font-mono text-xs text-fg-muted pt-0.5">
                {formatParis(l.sentAt, "dd/LL/yyyy HH:mm")}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-fg-muted">
                    {l.kind === "sequence"
                      ? `step ${l.sequenceStep}`
                      : (campaignName.get(l.campaignId ?? "") ?? "campagne")}
                  </span>
                  {l.test ? <Badge tone="accent">test</Badge> : null}
                  {l.dryRun ? <Badge tone="queued">dryRun</Badge> : null}
                  {!l.dryRun && !l.imapArchived ? <Badge tone="failed">non archivé</Badge> : null}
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
      )}

      {pages > 1 ? (
        <nav className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={hrefWith(sp, { page: String(page - 1) })} className="text-accent hover:underline">
              ← Plus récents
            </Link>
          ) : (
            <span />
          )}
          <span className="font-mono text-xs text-fg-muted">
            page {page} / {pages}
          </span>
          {page < pages ? (
            <Link href={hrefWith(sp, { page: String(page + 1) })} className="text-accent hover:underline">
              Plus anciens →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
