import Link from "next/link";
import { BookMarked, ShieldAlert } from "lucide-react";
import { Card } from "@/modules/shared/ui/primitives";

export const metadata = { title: "Guide" };

// Mode d'emploi de Posty — écrit pour un humain ET pour un agent navigateur
// (Claude in Chrome / Cowork) : carte des pages avec leurs paramètres d'URL,
// tâches courantes pas à pas, et règles de sécurité. Page statique.

const PAGES: Array<{ href: string; name: string; what: string; params?: string }> = [
  { href: "/mailing", name: "Dashboard", what: "Quota du jour, prochain créneau, choses à traiter, santé du worker. Boutons Arrêt d'urgence et dryRun." },
  { href: "/mailing/inbox", name: "Boîte", what: "Réponses de prospects à traiter (extrait de la réponse), pauses manuelles, hard bounces." },
  {
    href: "/mailing/queue",
    name: "File",
    what: "Mails programmés et leur statut. Sujet et corps sont figés ; la signature est ajoutée à l'envoi.",
    params: "?status=pending|sending|sent|failed|cancelled · ?q=texte · ?page=N",
  },
  {
    href: "/mailing/log",
    name: "Journal",
    what: "Mails réellement partis (source du quota).",
    params: "?q=email-ou-sujet · ?kind=sequence|seq0|seq1|seq2|campaign · ?unarchived=1 · ?dryrun=1 · ?tests=1 · ?page=N",
  },
  {
    href: "/mailing/contacts",
    name: "Contacts",
    what: "Sociétés Twenty : état de séquence, salutation, pause/reprise, historique (bouton chevron).",
    params: "?q=nom-ou-email · ?statut=PROSPECT|CLIENT|PARTENAIRE · ?etat=AUTO|MANUAL|QUEUED|PAUSED|BOUNCE",
  },
  { href: "/mailing/campaigns", name: "Campagnes", what: "Envois ponctuels à une sélection de contacts, derrière la séquence dans la file." },
  { href: "/mailing/sequence", name: "Séquence", what: "Templates des 3 mails (step 0, relances 1 et 2), blocs réutilisables, créneaux, quota, délais." },
  { href: "/mailing/test", name: "Test d'envoi", what: "Envoie un mail réel (rendu complet + signature) à une adresse choisie. N'affecte ni Twenty, ni le quota, ni les prospects." },
  { href: "/mailing/settings", name: "Réglages", what: "SMTP, IMAP, Twenty, Pushover, signature HTML, génération des salutations." },
];

const TASKS: Array<{ title: string; steps: string[] }> = [
  {
    title: "Traiter une réponse de prospect",
    steps: [
      "Ouvrir /mailing/inbox, section « Réponses en attente ».",
      "Lire l'extrait affiché sous le nom du contact.",
      "Rendre compte à l'utilisateur et lui demander quoi faire : « Passer en CLIENT » (il devient client dans Twenty) ou « Reprendre la séquence » (les relances reprennent).",
      "Cliquer le bouton choisi par l'utilisateur, confirmer dans la boîte de dialogue, vérifier la notification verte.",
    ],
  },
  {
    title: "Savoir pourquoi un contact n'a pas reçu de mail",
    steps: [
      "Ouvrir /mailing/contacts?q=<nom ou email>.",
      "Lire la ligne « état de séquence » et les badges (manuel, pause, bounce, en file).",
      "Cliquer le chevron à gauche du nom pour afficher l'historique (envois, échecs, annulations, réponses).",
      "Si un envoi est en échec : /mailing/queue?status=failed&q=<email> pour lire l'erreur.",
    ],
  },
  {
    title: "Vérifier le rendu d'un mail avant un envoi réel",
    steps: [
      "Ouvrir /mailing/test.",
      "Choisir le mail (step 0, 1, 2 ou une campagne) et un contact modèle.",
      "Cliquer « Prévisualiser » : sujet, salutation et partie texte s'affichent (rien n'est envoyé).",
      "Pour un envoi réel, utiliser uniquement l'adresse de l'utilisateur dans « Adresse de test ».",
    ],
  },
  {
    title: "Faire un point quotidien",
    steps: [
      "Dashboard : lire « Quota du jour », le bandeau « à traiter » et la carte « Santé du worker » (une icône rouge = job en retard ou en échec).",
      "Boîte : compter les réponses en attente.",
      "File ?status=failed : lister les échecs et leur erreur.",
      "Rendre compte sans rien modifier.",
    ],
  },
];

const GLOSSARY: Array<[string, string]> = [
  ["Step 0 / 1 / 2", "Premier contact, puis 1re et 2e relance de la séquence automatique."],
  ["dryRun", "Mode simulation : la file avance et le journal s'écrit, mais aucun mail ne part et Twenty n'est pas modifié."],
  ["Arrêt d'urgence (paused)", "Plus aucun mail ne part. La file est conservée."],
  ["Pause d'un contact", "Ce contact ne reçoit plus rien (posée automatiquement quand il répond, ou à la main)."],
  ["Hard bounce", "Adresse invalide : le contact est sorti de la séquence (isAutoHandled=false dans Twenty)."],
  ["Auto / manuel", "isAutoHandled dans Twenty : seuls les PROSPECT « auto » reçoivent la séquence."],
  ["Interrupted", "Envoi interrompu par un arrêt du worker : le mail est peut-être parti, vérifier avant « Réessayer »."],
];

export default function GuidePage() {
  return (
    <div className="p-8 space-y-8 max-w-4xl">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <BookMarked size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Guide d&apos;utilisation</h1>
        </div>
        <p className="text-sm text-fg-muted">
          Posty prospecte des écoles et organismes de formation par email : séquence automatique en 3 mails pilotée par
          Twenty CRM, campagnes ponctuelles, détection des réponses et des bounces. Ce guide sert aussi aux agents
          (Claude in Chrome) qui utilisent l&apos;app.
        </p>
      </header>

      <Card className="p-5 space-y-3 border-failed/40">
        <h2 className="flex items-center gap-2 font-medium text-failed">
          <ShieldAlert size={18} strokeWidth={1.5} />
          Règles pour un agent : jamais sans accord explicite de l&apos;utilisateur
        </h2>
        <ul className="list-disc pl-5 space-y-1 text-sm">
          <li>Désactiver dryRun, ou lever l&apos;arrêt d&apos;urgence (des mails partiraient aux prospects).</li>
          <li>« Passer en CLIENT », « Réactiver » un bounce, ou « Mettre la campagne en file ».</li>
          <li>Modifier un template, un bloc, les créneaux, le quota ou les réglages SMTP / IMAP / Twenty.</li>
          <li>Envoyer un test à une autre adresse que celle de l&apos;utilisateur.</li>
          <li>« Réessayer » un envoi marqué « interrupted ».</li>
        </ul>
        <p className="text-sm text-fg-muted">
          Autorisé sans demander : lire toutes les pages, filtrer, rechercher, prévisualiser un mail de test. En cas de
          doute, s&apos;arrêter et demander. Toute action qui modifie quelque chose ouvre une boîte de confirmation et se
          termine par une notification (verte = succès, rouge = échec, reste affichée).
        </p>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-mono uppercase tracking-wider text-fg-muted">Pages</h2>
        <Card className="divide-y divide-border">
          {PAGES.map((p) => (
            <div key={p.href} className="px-4 py-3 space-y-1">
              <div className="flex items-baseline gap-3">
                <Link href={p.href} className="font-medium text-accent hover:underline">
                  {p.name}
                </Link>
                <code className="font-mono text-xs text-fg-muted">{p.href}</code>
              </div>
              <p className="text-sm text-fg-muted">{p.what}</p>
              {p.params ? <p className="font-mono text-xs text-fg-muted">Paramètres : {p.params}</p> : null}
            </div>
          ))}
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-mono uppercase tracking-wider text-fg-muted">Tâches courantes</h2>
        {TASKS.map((t) => (
          <Card key={t.title} className="p-4 space-y-2">
            <h3 className="font-medium">{t.title}</h3>
            <ol className="list-decimal pl-5 space-y-1 text-sm text-fg-muted">
              {t.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-mono uppercase tracking-wider text-fg-muted">Vocabulaire</h2>
        <Card className="p-4">
          <dl className="grid grid-cols-[minmax(10rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
            {GLOSSARY.map(([term, def]) => (
              <div key={term} className="contents">
                <dt className="font-medium">{term}</dt>
                <dd className="text-fg-muted">{def}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>
    </div>
  );
}
