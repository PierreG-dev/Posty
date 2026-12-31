import Link from "next/link";
import { Send } from "lucide-react";
import { Button, Checkbox, Input, LinkTabs, Select } from "@/modules/shared/ui/primitives";
import {
  countQueue,
  countQueueGroupedByStatus,
  listQueue,
  type ListQueueQuery,
} from "@/modules/mailing/repositories/mail-queue-repo";
import { listLogs } from "@/modules/mailing/repositories/mail-log-repo";
import { listCampaigns } from "@/modules/mailing/repositories/campaigns-repo";
import {
  ENVOIS_VUES,
  ENVOI_TYPES,
  TYPE_LABEL,
  VUE_LABEL,
  VUE_STATUS,
  envoisHref,
  parseEnvoisParams,
  typeFilter,
  type EnvoisParams,
  type EnvoisVue,
} from "@/modules/mailing/domain/envois";
import { plural } from "@/modules/mailing/domain/labels";
import { QueueList, type SerializableEntry } from "./QueueList";
import { LogList } from "./LogList";

export const metadata = { title: "Envois" };

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const VUE_HINT: Record<EnvoisVue, string> = {
  programmes: "Dans l'ordre où ils partiront. Objet et texte sont figés ; la signature est ajoutée au moment de l'envoi.",
  "en-cours": "En train de partir. Une entrée qui reste ici plus de 15 min passe en échec « interrompu ».",
  envoyes: "Ce qui est réellement parti (c'est ce qui compte dans le plafond du jour).",
  echecs: "Mails qui n'ont pas pu partir. Lire l'erreur, corriger, puis « Relancer l'envoi ».",
  annules: "Mails annulés (réponse du contact, annulation à la main, envois suspendus…).",
};

// État vide de chaque vue : dire pourquoi c'est vide et où aller.
function emptyFor(p: EnvoisParams): React.ReactNode {
  if (p.q || p.type) {
    return (
      <>
        <p>Aucun mail ne correspond à ces filtres.</p>
        <Link href={envoisHref({ vue: p.vue })} className="text-accent hover:underline">
          Effacer les filtres
        </Link>
      </>
    );
  }
  switch (p.vue) {
    case "programmes":
      return (
        <>
          <p>Aucun mail programmé.</p>
          <p className="text-xs">
            Les mails de séquence sont programmés chaque matin à 6:00 pour les écoles en suivi automatique ; une campagne se programme
            depuis Campagnes.
          </p>
          <p>
            <Link href="/mailing/contacts?etat=AUTO" className="text-accent hover:underline">
              Voir les écoles en suivi automatique
            </Link>{" "}
            ·{" "}
            <Link href="/mailing/campaigns" className="text-accent hover:underline">
              Campagnes
            </Link>
          </p>
        </>
      );
    case "en-cours":
      return <p>Aucun mail en train de partir.</p>;
    case "echecs":
      return <p>Aucun échec. Tout est parti correctement.</p>;
    case "annules":
      return <p>Aucun mail annulé.</p>;
    case "envoyes":
      return (
        <>
          <p>Aucun envoi réel enregistré.</p>
          <p className="text-xs">
            Les envois simulés et les tests sont masqués par défaut.{" "}
            <Link href={envoisHref({ vue: "envoyes", simulation: true, tests: true })} className="text-accent hover:underline">
              Les afficher
            </Link>
          </p>
        </>
      );
  }
}

// Ancienne File (mail_queue) + ancien Journal (mail_log) réunis. Tout
// l'état est dans l'URL : ?vue=programmes|en-cours|envoyes|echecs|annules,
// ?type=…, ?q=…, ?page=N (voir domain/envois.ts).
export default async function EnvoisPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = parseEnvoisParams(await searchParams);
  const [counts, campaigns] = await Promise.all([countQueueGroupedByStatus(), listCampaigns()]);
  const campaignNames = Object.fromEntries(campaigns.map((c) => [c._id, c.name]));
  const { kind, step } = typeFilter(p.type);

  let total = 0;
  let list: React.ReactNode;
  if (p.vue === "envoyes") {
    const res = await listLogs({
      kind,
      step,
      q: p.q || undefined,
      includeTests: p.tests,
      includeDryRun: p.simulation,
      notArchivedOnly: p.nonArchives,
      page: p.page,
      pageSize: PAGE_SIZE,
    });
    total = res.total;
    list = <LogList items={res.items} campaignNames={campaignNames} empty={emptyFor(p)} />;
  } else {
    const status = VUE_STATUS[p.vue];
    const query: ListQueueQuery = { status, kind, sequenceStep: step, q: p.q || undefined };
    const [entries, n] = await Promise.all([
      listQueue({
        ...query,
        sort: p.vue === "programmes" ? "priority" : "updated",
        limit: PAGE_SIZE,
        skip: (p.page - 1) * PAGE_SIZE,
      }),
      countQueue(query),
    ]);
    total = n;
    const serializable: SerializableEntry[] = entries.map((e) => ({
      ...e,
      createdAt: e.createdAt.toISOString(),
      sentAt: e.sentAt?.toISOString() ?? null,
      updatedAt: e.updatedAt.toISOString(),
    }));
    list = <QueueList entries={serializable} campaignNames={campaignNames} empty={emptyFor(p)} />;
  }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const tabs = ENVOIS_VUES.map((v) => ({
    href: envoisHref({ vue: v, type: p.type, q: p.q }),
    label: VUE_LABEL[v],
    active: v === p.vue,
    count: v === "envoyes" ? undefined : counts[VUE_STATUS[v]],
    tone: v === "echecs" ? ("failed" as const) : undefined,
  }));

  return (
    <div className="p-8 space-y-5 max-w-6xl">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <Send size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Envois</h1>
        </div>
        <p className="text-sm text-fg-muted">Ce qui va partir, ce qui est parti, et ce qui a échoué.</p>
      </header>

      <LinkTabs label="Type d'envois affichés" tabs={tabs} />
      <p className="text-xs text-fg-muted">{VUE_HINT[p.vue]}</p>

      <form method="get" action="/mailing/envois" className="flex flex-wrap items-center gap-3">
        {p.vue !== "programmes" ? <input type="hidden" name="vue" value={p.vue} /> : null}
        <Input
          type="search"
          name="q"
          aria-label="Rechercher par école, email ou objet"
          defaultValue={p.q}
          placeholder="École, email, objet…"
          className="max-w-xs"
        />
        <Select name="type" aria-label="Filtrer par type de mail" defaultValue={p.type ?? ""} className="w-56">
          <option value="">Tous les mails</option>
          {ENVOI_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        {p.vue === "envoyes" ? (
          <>
            <Checkbox name="non-archives" value="1" defaultChecked={p.nonArchives} label="Seulement les non archivés" />
            <Checkbox name="simulation" value="1" defaultChecked={p.simulation} label="Inclure les envois simulés" />
            <Checkbox name="tests" value="1" defaultChecked={p.tests} label="Inclure les tests" />
          </>
        ) : null}
        <Button type="submit" size="sm">
          Filtrer
        </Button>
        {p.q || p.type ? (
          <Link href={envoisHref({ vue: p.vue })} className="text-xs text-accent hover:underline">
            Effacer les filtres
          </Link>
        ) : null}
        <span className="ml-auto text-xs font-mono text-fg-muted">{plural(total, "mail")}</span>
      </form>

      {list}

      {pages > 1 ? <Pager p={p} pages={pages} /> : null}
    </div>
  );
}

function Pager({ p, pages }: { p: EnvoisParams; pages: number }) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
      {p.page > 1 ? (
        <Link href={envoisHref({ ...p, page: p.page - 1 })} className="text-accent hover:underline">
          ← Page précédente
        </Link>
      ) : (
        <span />
      )}
      <span className="font-mono text-xs text-fg-muted">
        page {p.page} / {pages}
      </span>
      {p.page < pages ? (
        <Link href={envoisHref({ ...p, page: p.page + 1 })} className="text-accent hover:underline">
          Page suivante →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
