import Link from "next/link";
import { ExternalLink, Inbox } from "lucide-react";
import { formatParis } from "@/modules/shared/luxon";
import { Alert, Badge, Card } from "@/modules/shared/ui/primitives";
import { loadInbox, type InboxRow } from "@/modules/mailing/services/contact-actions";
import { ContactActionButtons, type ContactAction } from "@/modules/mailing/ui/contact-action-buttons";

export const metadata = { title: "Réponses" };

export const dynamic = "force-dynamic";

// §8.2 CDC-02 — ce qui demande une action humaine : réponses à traiter en
// tête, puis pauses manuelles et hard bounces (réhabilitables).
export default async function MailingInboxPage() {
  const { replies, manualPauses, hardBounces, twentyError } = await loadInbox();

  return (
    <div className="p-8 space-y-8 max-w-5xl">
      <header className="flex items-center gap-3">
        <Inbox size={22} strokeWidth={1.5} className="text-accent" />
        <h1 className="text-xl font-semibold">Réponses et contacts à traiter</h1>
      </header>

      {twentyError ? <Alert tone="warning">{twentyError}</Alert> : null}

      <Section
        title="Réponses à lire"
        count={replies.length}
        hint="La séquence de ces écoles est suspendue depuis leur réponse. Choisis : passer en client, reprendre les relances, ou ne plus les contacter (si elles le demandent)."
        empty={
          <>
            Aucune réponse en attente. Les réponses sont détectées chaque matin à 7:00.{" "}
            <Link href="/mailing/envois?vue=envoyes" className="underline">
              Voir les derniers envois
            </Link>
          </>
        }
      >
        {replies.map((r) => (
          <ContactCard key={r.meta.companyId} row={r} actions={["promote", "resume", "suppress"]}>
            {r.meta.lastReply ? (
              <div className="mt-3 rounded-md border border-border bg-bg p-3 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                  <span className="font-mono">{r.meta.lastReply.from}</span>
                  <span>·</span>
                  <span className="font-mono">{formatParis(r.meta.lastReply.at, "dd/LL HH:mm")}</span>
                </div>
                {r.meta.lastReply.subject ? <div className="text-sm font-medium">{r.meta.lastReply.subject}</div> : null}
                {r.meta.lastReply.snippet ? (
                  <p className="text-sm text-fg-muted whitespace-pre-wrap">{r.meta.lastReply.snippet}</p>
                ) : (
                  <p className="text-xs text-fg-muted italic">Pas d&apos;extrait texte (mail HTML uniquement).</p>
                )}
              </div>
            ) : null}
          </ContactCard>
        ))}
      </Section>

      {manualPauses.length > 0 ? (
        <Section title="Suspendus à la main" count={manualPauses.length} hint="Ils ne reçoivent plus aucun mail automatique jusqu'à la reprise.">
          {manualPauses.map((r) => (
            <ContactCard key={r.meta.companyId} row={r} actions={["resume"]} />
          ))}
        </Section>
      ) : null}

      {hardBounces.length > 0 ? (
        <Section
          title="Adresses invalides"
          count={hardBounces.length}
          hint="Le serveur du destinataire a refusé le mail. Corrige l'adresse dans Twenty, puis réactive le contact."
        >
          {hardBounces.map((r) => (
            <ContactCard key={r.meta.companyId} row={r} actions={["reactivate"]}>
              <div className="mt-1 text-xs text-fg-muted font-mono">
                {r.meta.bounce?.lastCode ?? "—"}
                {r.meta.bounce?.lastAt ? ` · ${formatParis(r.meta.bounce.lastAt, "dd/LL/yyyy HH:mm")}` : ""}
                {" · passé en suivi manuel"}
              </div>
            </ContactCard>
          ))}
        </Section>
      ) : null}
    </div>
  );
}

function Section({
  title,
  count,
  hint,
  empty,
  children,
}: {
  title: string;
  count: number;
  hint?: string;
  empty?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-mono uppercase tracking-wider text-fg-muted">
        {title} ({count})
      </h2>
      {hint && count > 0 ? <p className="text-xs text-fg-muted -mt-1">{hint}</p> : null}
      {count === 0 && empty ? <Alert tone="info">{empty}</Alert> : <div className="space-y-3">{children}</div>}
    </section>
  );
}

function ContactCard({
  row,
  actions,
  children,
}: {
  row: InboxRow;
  actions: ContactAction[];
  children?: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold truncate">{row.name}</span>
            {row.twentyUrl ? (
              <a
                href={row.twentyUrl}
                target="_blank"
                rel="noreferrer"
                className="text-fg-muted hover:text-accent"
                title="Ouvrir dans Twenty"
                aria-label={`Ouvrir ${row.name} dans Twenty`}
              >
                <ExternalLink size={14} strokeWidth={1.5} />
              </a>
            ) : null}
            {row.meta.pausedAt ? (
              <Badge tone="neutral">depuis {formatParis(row.meta.pausedAt, "dd/LL")}</Badge>
            ) : null}
          </div>
          <div className="text-xs font-mono text-fg-muted truncate">{row.email ?? row.meta.companyId}</div>
        </div>
        <ContactActionButtons companyId={row.meta.companyId} actions={actions} />
      </div>
      {children}
    </Card>
  );
}
