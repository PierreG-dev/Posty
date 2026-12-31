import Link from "next/link";
import { DateTime } from "luxon";
import { CheckCircle2, CircleAlert, CircleX, Clock, Sun } from "lucide-react";
import { Alert, Badge, Card } from "@/modules/shared/ui/primitives";
import { PARIS, formatParis } from "@/modules/shared/luxon";
import { loadToday } from "@/modules/mailing/services/today";
import type { JobHealthRow } from "@/modules/mailing/services/job-health";
import type { NextRunGroup } from "@/modules/mailing/domain/next-run";
import { ControlToggles } from "@/modules/mailing/ui/control-toggles";
import { MODE_LABEL, plural } from "@/modules/mailing/domain/labels";
import { blackoutRangeLabel } from "@/modules/mailing/domain/blackout";

export const metadata = { title: "Aujourd'hui" };

export const dynamic = "force-dynamic";

const DOW_SHORT = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] as const;

// Page d'accueil : 1) ce qui demande une action, 2) ce qui part au prochain
// créneau, 3) est-ce que la prospection marche. Le détail technique (tâches
// automatiques) n'est déplié qu'en cas de problème.
export default async function TodayPage() {
  const now = new Date();
  const d = await loadToday(now);
  const { settings, todo, next, week, funnel } = d;
  const nowP = DateTime.fromJSDate(now).setZone(PARIS).setLocale("fr");
  const slot = next.at ? DateTime.fromISO(next.at).setZone(PARIS).setLocale("fr") : null;

  const actions: Array<{ href: string; tone: "warning" | "danger" | "info"; text: string; cta: string }> = [];
  if (todo.replies > 0) {
    actions.push({
      href: "/mailing/inbox",
      tone: "warning",
      text: todo.replies > 1 ? `${todo.replies} réponses d'écoles à lire` : "1 réponse d'école à lire",
      cta: "Ouvrir les réponses",
    });
  }
  if (todo.failed > 0) {
    actions.push({
      href: "/mailing/envois?vue=echecs",
      tone: "danger",
      text: `${plural(todo.failed, "envoi")} en échec${todo.firstFailedName ? ` (${todo.firstFailedName}${todo.failed > 1 ? "…" : ""})` : ""}`,
      cta: "Voir l'erreur",
    });
  }
  if (todo.hardBounces > 0) {
    actions.push({
      href: "/mailing/inbox",
      tone: "info",
      text: todo.hardBounces > 1 ? `${todo.hardBounces} adresses invalides` : "1 adresse invalide",
      cta: "Corriger",
    });
  }
  const healthIssues = d.health.filter((h) => h.missedAt || h.lastOk === false);
  if (healthIssues.length > 0) {
    actions.push({ href: "#taches", tone: "danger", text: `${plural(healthIssues.length, "tâche automatique", "tâches automatiques")} en retard ou en échec`, cta: "Détails" });
  }

  const maxDay = Math.max(1, ...week.perDay.map((x) => x.count));
  const rate = (n: number) => (funnel.contacted > 0 ? ` (${((n / funnel.contacted) * 100).toFixed(1).replace(".", ",")} %)` : "");

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Sun size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">
            Aujourd&apos;hui <span className="text-fg-muted font-normal">· {nowP.toFormat("cccc d LLLL")}</span>
          </h1>
        </div>
        <ControlToggles paused={settings.paused} dryRun={settings.dryRun} />
      </header>

      {settings.paused ? (
        <Alert tone="danger">
          <b>{MODE_LABEL.paused}</b> : aucun mail ne part tant que les envois ne sont pas repris. Ce qui est programmé est
          conservé.
        </Alert>
      ) : settings.dryRun ? (
        <Alert tone="warning">
          <b>{MODE_LABEL.dryRun}</b> : aux heures d&apos;envoi, les mails programmés sont traités et notés comme envoyés, mais
          aucun ne part réellement et Twenty n&apos;est pas modifié.
        </Alert>
      ) : null}

      {d.blackoutNow ? (
        <Alert tone="info">
          <b>Période sans envoi</b>
          {d.blackoutNow.label ? ` (${d.blackoutNow.label})` : ""} {blackoutRangeLabel(d.blackoutNow)} : rien ne part, les mails
          programmés attendent la reprise.{" "}
          <Link href="/mailing/sequence" className="underline">
            Modifier
          </Link>
        </Alert>
      ) : null}

      {d.setup.some((st) => !st.done) ? (
        <Card className="p-4 space-y-2">
          <h2 className="text-sm font-medium">
            Pour démarrer{" "}
            <span className="text-fg-muted font-normal">
              · {d.setup.filter((st) => st.done).length}/{d.setup.length} étapes
            </span>
          </h2>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {d.setup.map((st) => (
              <li key={st.id}>
                {st.done ? (
                  <span className="text-published">
                    <span aria-hidden>✓ </span>
                    {st.label}
                  </span>
                ) : (
                  <Link href={st.href} className="text-fg-muted hover:text-accent">
                    <span aria-hidden>☐ </span>
                    {st.label} <span className="sr-only">(à faire)</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section aria-labelledby="todo-title" className="space-y-2">
        <h2 id="todo-title" className="text-xs font-mono uppercase tracking-wider text-fg-muted">
          À traiter
        </h2>
        {actions.length === 0 ? (
          <Alert tone="success">Rien à traiter. Tout suit son cours.</Alert>
        ) : (
          <Card className="divide-y divide-border">
            {actions.map((a) => (
              <Link key={a.text} href={a.href} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-2 transition-colors">
                <span className={a.tone === "danger" ? "text-failed" : a.tone === "warning" ? "text-accent" : "text-scheduled"}>{a.text}</span>
                <span className="text-sm text-accent shrink-0">{a.cta} →</span>
              </Link>
            ))}
          </Card>
        )}
      </section>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-medium">
            Prochain envoi :{" "}
            {slot ? (
              <>
                <span className="font-mono">{slot.toFormat("cccc d LLL 'à' HH:mm")}</span>{" "}
                <span className="text-sm text-fg-muted font-normal">({slot.toRelative({ base: nowP }) ?? ""})</span>
              </>
            ) : (
              <span className="text-fg-muted">aucune heure d&apos;envoi configurée</span>
            )}
          </h2>
          <div className="text-sm text-fg-muted">
            Envoyés aujourd&apos;hui{" "}
            <span className="font-mono text-fg">
              {d.sentToday}/{settings.dailyCap}
            </span>
          </div>
        </div>

        {slot ? (
          <>
            <p className="text-sm">
              <b className="font-mono">{next.preview.total}</b> mail{next.preview.total > 1 ? "s" : ""} prévu
              {next.preview.total > 1 ? "s" : ""} <span className="text-fg-muted">sur {settings.dailyCap} max par jour</span>
            </p>
            <ul className="space-y-1.5 text-sm">
              <GroupLine label="Relances" group={next.preview.relances} />
              <GroupLine label="Premiers mails" group={next.preview.premiers} />
              <GroupLine label="Campagnes" group={next.preview.campagnes} />
            </ul>
            <div className="text-xs text-fg-muted space-y-1">
              {next.preview.leftOver > 0 ? (
                <p>
                  {plural(next.preview.leftOver, "autre mail programmé")} partira{next.preview.leftOver > 1 ? "ont" : ""} aux heures d&apos;envoi
                  suivantes (maximum du jour atteint).
                </p>
              ) : null}
              {next.moreMayCome ? <p>D&apos;autres mails peuvent s&apos;ajouter lors de la vérification quotidienne de 6:00.</p> : null}
              <p>Les relances partent en priorité, puis les premiers mails, puis les campagnes.</p>
            </div>
          </>
        ) : null}

        <div className="border-t border-border pt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          {todo.sending > 0 ? (
            <Link href="/mailing/envois?vue=en-cours" className="text-scheduled hover:underline">
              {todo.sending} en cours d&apos;envoi
            </Link>
          ) : (
            <span />
          )}
          <Link href="/mailing/envois" className="text-accent hover:underline">
            Voir tous les mails programmés →
          </Link>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <h2 className="text-xs font-mono uppercase tracking-wider text-fg-muted">Cette semaine</h2>
          <p className="text-sm">
            <b className="font-mono">{week.sent}</b> envoyé{week.sent > 1 ? "s" : ""} ·{" "}
            <b className="font-mono">{week.replies}</b> réponse{week.replies > 1 ? "s" : ""}
            {week.hardBounces > 0 ? (
              <>
                {" · "}
                <span className="text-failed">
                  {week.hardBounces > 1 ? `${week.hardBounces} adresses invalides` : "1 adresse invalide"}
                </span>
              </>
            ) : null}
          </p>
          <div className="flex items-end gap-2 h-20" role="img" aria-label={`Envois par jour cette semaine : ${week.perDay.map((x, i) => `${DOW_SHORT[i]} ${x.count}`).join(", ")}`}>
            {week.perDay.map((x, i) => (
              <div key={x.day} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <span className="text-[10px] font-mono text-fg-muted">{x.count || ""}</span>
                <div
                  className={x.day === nowP.toISODate() ? "w-full rounded-sm bg-accent" : "w-full rounded-sm bg-accent/40"}
                  style={{ height: `${Math.max(x.count > 0 ? 8 : 2, (x.count / maxDay) * 100)}%` }}
                />
                <span className="text-[10px] font-mono text-fg-muted">{DOW_SHORT[i]}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-xs font-mono uppercase tracking-wider text-fg-muted">Depuis le début</h2>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt>Écoles contactées</dt>
              <dd className="font-mono">{funnel.contacted}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Ont répondu</dt>
              <dd className="font-mono">
                {funnel.replied}
                <span className="text-fg-muted">{rate(funnel.replied)}</span>
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Passées en client</dt>
              <dd className="font-mono">
                {funnel.promoted}
                <span className="text-fg-muted">{rate(funnel.promoted)}</span>
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-fg-muted">
            Réponses comptées depuis le lot 14, clients depuis le bouton « Passer en client » de Posty (lot 16).
          </p>
        </Card>
      </div>

      <HealthCard rows={d.health} />
    </div>
  );
}

function GroupLine({ label, group }: { label: string; group: NextRunGroup }) {
  return (
    <li className="flex gap-3">
      <span className="font-mono w-8 text-right shrink-0">{group.count}</span>
      <span className="w-32 shrink-0">{label}</span>
      <span className="text-fg-muted truncate">
        {group.sample.join(", ")}
        {group.count > group.sample.length ? ", …" : ""}
      </span>
    </li>
  );
}

function HealthCard({ rows }: { rows: JobHealthRow[] }) {
  const issues = rows.filter((h) => h.missedAt || h.lastOk === false);
  const lastSend = rows.find((h) => h.job === "send")?.lastRunAt ?? null;
  return (
    <details id="taches" open={issues.length > 0} className="rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer px-5 py-3 text-sm flex items-center gap-2">
        {issues.length > 0 ? (
          <>
            <CircleAlert size={15} strokeWidth={1.5} className="text-failed" />
            <span className="text-failed">{plural(issues.length, "tâche automatique", "tâches automatiques")} en retard ou en échec</span>
          </>
        ) : (
          <>
            <CheckCircle2 size={15} strokeWidth={1.5} className="text-published" />
            <span>Tâches automatiques à l&apos;heure</span>
            {lastSend ? <span className="text-fg-muted">· dernier passage d&apos;envoi {formatParis(lastSend, "dd/LL HH:mm")}</span> : null}
          </>
        )}
        <Badge tone="neutral" className="ml-auto">
          détails
        </Badge>
      </summary>
      <ul className="divide-y divide-border border-t border-border px-5">
        {rows.map((h) => (
          <HealthRow key={h.job} row={h} />
        ))}
      </ul>
    </details>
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
          <span className="text-failed">n&apos;a pas tourné le {formatParis(row.missedAt, "dd/LL à HH:mm")} — worker arrêté ? </span>
        ) : null}
        {row.lastSummary ?? (row.lastRunAt ? "" : "jamais exécuté depuis la mise à jour")}
      </span>
      <span className="font-mono text-xs text-fg-muted shrink-0">{row.lastRunAt ? formatParis(row.lastRunAt, "dd/LL HH:mm") : "—"}</span>
    </li>
  );
}
