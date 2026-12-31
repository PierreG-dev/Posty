import Link from "next/link";
import { CheckCircle2, CircleAlert, CircleX, Clock, Mail } from "lucide-react";
import { Alert, Badge, Card } from "@/modules/shared/ui/primitives";
import { formatParis } from "@/modules/shared/luxon";
import { getMailSettings } from "@/modules/mailing/repositories/mail-settings-repo";
import { countPendingBreakdown, countQueueByStatus } from "@/modules/mailing/repositories/mail-queue-repo";
import { countBreakdownOnParisDay } from "@/modules/mailing/repositories/mail-log-repo";
import { countMeta } from "@/modules/mailing/repositories/company-meta-repo";
import { getJobHealth, type JobHealthRow } from "@/modules/mailing/services/job-health";
import { computeNextSlot } from "@/modules/mailing/domain/schedule";
import { ControlToggles } from "@/modules/mailing/ui/control-toggles";
import { MODE_LABEL, TECH_TERM } from "@/modules/mailing/domain/labels";

export const metadata = { title: "Aujourd'hui" };

export const dynamic = "force-dynamic";

const DOW_LABELS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] as const;

export default async function MailingDashboardPage() {
  const now = new Date();
  const [settings, sentToday, pending, replies, hardBounces, failed, sending, health] = await Promise.all([
    getMailSettings(),
    countBreakdownOnParisDay(now),
    countPendingBreakdown(),
    countMeta({ paused: true, pausedReason: "reply" }),
    countMeta({ bounceKind: "hard" }),
    countQueueByStatus("failed"),
    countQueueByStatus("sending"),
    getJobHealth(now),
  ]);

  const nextSlot = computeNextSlot(settings.sendDays, now);
  const jours = settings.sendDays.map((d) => `${DOW_LABELS[d.dayOfWeek - 1] ?? "?"} ${d.time}`).join(" · ");
  const missed = health.filter((h) => h.missedAt);

  const todo: Array<{ href: string; tone: "warning" | "danger" | "info"; text: string }> = [];
  if (replies > 0) todo.push({ href: "/mailing/inbox", tone: "warning", text: `${replies} réponse${replies > 1 ? "s" : ""} à traiter` });
  if (failed > 0) todo.push({ href: "/mailing/envois?vue=echecs", tone: "danger", text: `${failed} envoi${failed > 1 ? "s" : ""} en échec` });
  if (missed.length > 0) todo.push({ href: "#sante", tone: "danger", text: `${missed.length} job${missed.length > 1 ? "s" : ""} en retard` });
  if (hardBounces > 0) todo.push({ href: "/mailing/inbox", tone: "info", text: hardBounces > 1 ? `${hardBounces} adresses invalides` : "1 adresse invalide" });

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Mail size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Aujourd&apos;hui</h1>
          {settings.dryRun ? <Badge tone="queued">{MODE_LABEL.dryRun}</Badge> : null}
          {settings.paused ? <Badge tone="failed">{MODE_LABEL.paused}</Badge> : null}
        </div>
        <ControlToggles paused={settings.paused} dryRun={settings.dryRun} />
      </header>

      {settings.paused ? (
        <Alert tone="danger">
          <b>Envois suspendus</b> : aucun mail ne part tant que les envois ne sont pas repris. Ce qui est programmé est
          conservé.
        </Alert>
      ) : settings.dryRun ? (
        <Alert tone="warning">
          <b>Mode simulation</b> : aux heures d&apos;envoi, les mails programmés sont traités et notés comme envoyés, mais
          aucun ne part réellement et Twenty n&apos;est pas modifié.
        </Alert>
      ) : null}

      {/* §11 CDC-02 — ce qui demande une action humaine passe en tête. */}
      {todo.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {todo.map((t) => (
            <Link key={t.text} href={t.href}>
              <Alert tone={t.tone} className="hover:opacity-90 transition-opacity">
                <b>{t.text}</b> →
              </Alert>
            </Link>
          ))}
        </div>
      ) : (
        <Alert tone="success">Rien à traiter.</Alert>
      )}

      {/* Bloc quota — la conséquence du choix de priorité doit être visible. */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-fg-muted">Envoyés aujourd&apos;hui</div>
            <div className="font-mono text-2xl mt-1">
              {sentToday.total}
              <span className="text-fg-muted">/{settings.dailyCap}</span>
              <span className="text-xs text-fg-muted font-sans ml-2">max par jour</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-mono uppercase tracking-wider text-fg-muted">Prochain envoi</div>
            <div className="font-mono text-sm mt-1">
              {nextSlot ? nextSlot.setLocale("fr").toFormat("cccc dd LLL HH:mm") : "—"}
            </div>
          </div>
        </div>

        <div className="border-t border-border pt-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs font-mono uppercase tracking-wider text-fg-muted">
                <th className="text-left font-normal pb-2">Type</th>
                <th className="text-right font-normal pb-2 w-24">Envoyés</th>
                <th className="text-right font-normal pb-2 w-24">Programmés</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              <tr>
                <td className="py-1">
                  Relances <span className="text-fg-muted text-xs">(relance 1 et 2)</span>
                </td>
                <td className="text-right">{sentToday.byPriority.p1}</td>
                <td className="text-right">{pending.byPriority.p1}</td>
              </tr>
              <tr>
                <td className="py-1">
                  Premiers mails
                </td>
                <td className="text-right">{sentToday.byPriority.p2}</td>
                <td className="text-right">{pending.byPriority.p2}</td>
              </tr>
              <tr>
                <td className="py-1">Campagnes</td>
                <td className="text-right">{sentToday.byPriority.p3}</td>
                <td className="text-right">{pending.byPriority.p3}</td>
              </tr>
              <tr className="border-t border-border">
                <td className="pt-2 text-fg-muted text-xs">Total</td>
                <td className="text-right pt-2">{sentToday.total}</td>
                <td className="text-right pt-2">{pending.total}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-fg-muted mt-3">
            Les <b>relances</b> partent en priorité, même si le maximum du jour est atteint (elles comptent dans le total). Les{" "}
            <b>premiers mails</b> puis les <b>campagnes</b> utilisent ce qu&apos;il reste.
          </p>
        </div>

        <div className="border-t border-border pt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-fg-muted">
            Heures d&apos;envoi <span className="font-mono text-fg">{jours}</span> · relances à{" "}
            <span className="font-mono text-fg">+{settings.sequence.delays.join(" j / +")} j</span> ·{" "}
            <span title={TECH_TERM.jitter}>écart entre deux mails</span>{" "}
            <span className="font-mono text-fg">
              {settings.jitter.minSeconds}–{settings.jitter.maxSeconds} s
            </span>
            {sending > 0 ? (
              <>
                {" · "}
                <Link href="/mailing/envois?vue=en-cours" className="text-scheduled hover:underline">
                  {sending} en cours d&apos;envoi
                </Link>
              </>
            ) : null}
          </span>
          <Link href="/mailing/envois" className="text-accent hover:underline">
            Voir les envois programmés →
          </Link>
        </div>
      </Card>

      <Card className="p-5 space-y-3" >
        <div id="sante" className="text-xs font-mono uppercase tracking-wider text-fg-muted">
          Tâches automatiques
        </div>
        <ul className="divide-y divide-border">
          {health.map((h) => (
            <HealthRow key={h.job} row={h} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function HealthRow({ row }: { row: JobHealthRow }) {
  const icon = row.missedAt ? (
    <CircleAlert size={15} strokeWidth={1.5} className="text-failed" />
  ) : row.lastOk === false ? (
    <CircleX size={15} strokeWidth={1.5} className="text-failed" />
  ) : row.lastRunAt ? (
    <CheckCircle2 size={15} strokeWidth={1.5} className="text-published" />
  ) : (
    <Clock size={15} strokeWidth={1.5} className="text-fg-muted" />
  );
  return (
    <li className="py-2 flex items-start gap-3 text-sm">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="w-48 shrink-0">{row.label}</span>
      <span className="min-w-0 flex-1 text-fg-muted text-xs">
        {row.missedAt ? (
          <span className="text-failed">
            n&apos;a pas tourné le {formatParis(row.missedAt, "dd/LL à HH:mm")} — worker arrêté ?{" "}
          </span>
        ) : null}
        {row.lastSummary ?? (row.lastRunAt ? "" : "jamais exécuté depuis la mise à jour")}
      </span>
      <span className="font-mono text-xs text-fg-muted shrink-0">
        {row.lastRunAt ? formatParis(row.lastRunAt, "dd/LL HH:mm") : "—"}
      </span>
    </li>
  );
}
