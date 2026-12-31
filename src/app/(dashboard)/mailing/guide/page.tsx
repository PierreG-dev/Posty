import Link from "next/link";
import { BookMarked, ShieldAlert } from "lucide-react";
import { Card } from "@/modules/shared/ui/primitives";

export const metadata = { title: "Guide" };

// Mode d'emploi de Posty — écrit pour un humain ET pour un agent navigateur
// (Claude in Chrome / Cowork) : carte des pages avec leurs paramètres d'URL,
// tâches courantes pas à pas, et règles de sécurité. Page statique.

const PAGES: Array<{ href: string; name: string; what: string; params?: string }> = [
  {
    href: "/mailing",
    name: "Aujourd'hui",
    what: "Checklist « Pour démarrer » (tant qu'une étape manque), ce qui est à traiter, prochain envoi, semaine, depuis le début, tâches automatiques. Boutons « Suspendre les envois » et « Mode simulation ».",
  },
  { href: "/mailing/inbox", name: "Réponses", what: "Réponses d'écoles à lire (extrait), contacts suspendus à la main, adresses invalides." },
  {
    href: "/mailing/contacts",
    name: "Contacts",
    what: "Tableau des écoles avec leur état en une phrase. Cliquer une école ouvre sa fiche (salutation, historique, réponse, actions).",
    params: "?q=nom-ou-email · ?statut=PROSPECT|CLIENT|PARTENAIRE · ?etat=AUTO|MANUAL|QUEUED|PAUSED|BOUNCE · ?fiche=<companyId>",
  },
  {
    href: "/mailing/envois",
    name: "Envois",
    what: "Mails programmés (dans l'ordre de départ), en cours, envoyés, en échec, annulés. Objet et texte sont figés ; la signature est ajoutée à l'envoi.",
    params:
      "?vue=programmes|en-cours|envoyes|echecs|annules · ?type=sequence|premier|relance1|relance2|campagne · ?q=texte · ?page=N · (vue envoyes) ?non-archives=1 · ?simulation=1 · ?tests=1",
  },
  {
    href: "/mailing/campaigns",
    name: "Campagnes",
    what: "Un même message envoyé à une sélection d'écoles, après les mails de séquence. Assistant en 3 étapes (message, destinataires, vérifier), avec estimation de durée.",
    params: "/mailing/campaigns/<id>?etape=message|destinataires|verifier",
  },
  {
    href: "/mailing/sequence",
    name: "Séquence",
    what: "Les 3 mails automatiques sur une frise (délais entre eux), éditeur + aperçu réel avec signature, rythme d'envoi (heures, maximum par jour, périodes sans envoi) et blocs (repliés). Un seul bouton « Enregistrer ».",
    params: "?mail=premier|relance1|relance2",
  },
  {
    href: "/mailing/test",
    name: "Tester un mail",
    what: "Envoie un vrai mail (rendu complet + signature) à une adresse choisie. N'affecte ni Twenty, ni le maximum du jour, ni les écoles.",
    params: "?mail=premier|relance1|relance2 ou ?campagne=<id> · ?contact=<companyId>",
  },
  {
    href: "/mailing/exclusions",
    name: "Ne plus contacter",
    what: "Adresses et domaines (@ecole.fr) qui ne reçoivent plus aucun mail. Vérifié à la programmation et juste avant chaque envoi.",
  },
  {
    href: "/mailing/settings",
    name: "Réglages",
    what: "Un onglet par sujet, avec l'état du dernier test de connexion (✓ / ✕). « Tester la connexion » porte sur la configuration ENREGISTRÉE.",
    params: "?onglet=mode|smtp|imap|twenty|signature|salutations|notifications",
  },
];

const TASKS: Array<{ title: string; steps: string[] }> = [
  {
    title: "Traiter une réponse d'école",
    steps: [
      "Ouvrir /mailing/inbox, section « Réponses à lire ».",
      "Lire l'extrait affiché sous le nom du contact.",
      "Rendre compte à l'utilisateur et lui demander quoi faire : « Passer en client » (il devient CLIENT dans Twenty), « Reprendre la séquence » (les relances reprennent) ou « Ne plus contacter » (si l'école le demande).",
      "Cliquer le bouton choisi par l'utilisateur, confirmer dans la boîte de dialogue, vérifier la notification verte.",
    ],
  },
  {
    title: "Savoir pourquoi un contact n'a pas reçu de mail",
    steps: [
      "Ouvrir /mailing/contacts?q=<nom ou email>.",
      "Lire la colonne « État » (ex. « Relance 1 prévu à partir du 08/01 », « Suspendu à la main », « Adresse invalide »).",
      "Cliquer l'école (bouton « Ouvrir la fiche de … ») pour afficher l'historique : envois, échecs, annulations, réponse.",
      "Si un envoi est en échec : /mailing/envois?vue=echecs&q=<email> pour lire l'erreur.",
    ],
  },
  {
    title: "Vérifier le rendu d'un mail avant un envoi réel",
    steps: [
      "Ouvrir /mailing/sequence?mail=<premier|relance1|relance2> : l'aperçu à droite montre le mail réel (choisir une école dans « Pour l'école »). Rien n'est envoyé.",
      "Pour un envoi de test : /mailing/test?mail=<…>&contact=<companyId> (ou le bouton « M'envoyer ce mail en test »).",
      "Cliquer « Prévisualiser » : objet, salutation et texte s'affichent (rien n'est envoyé).",
      "Pour un envoi réel, utiliser uniquement l'adresse de l'utilisateur dans « Adresse de test ».",
    ],
  },
  {
    title: "Faire un point quotidien",
    steps: [
      "Aujourd'hui : lire le bandeau « à traiter », « Envoyés aujourd'hui », « Prochain envoi » et la carte « Tâches automatiques » (une icône rouge = tâche en retard ou en échec).",
      "Réponses : compter les réponses à lire.",
      "/mailing/envois?vue=echecs : lister les échecs et leur erreur.",
      "Rendre compte sans rien modifier.",
    ],
  },
];

// Vocabulaire affiché ↔ terme technique (code, Twenty, anciennes notifs).
const GLOSSARY: Array<[string, string]> = [
  ["Premier mail / Relance 1 / Relance 2", "Les 3 mails de la séquence automatique (step 0, 1, 2 dans le code)."],
  ["Mode simulation (dryRun)", "Aux heures d'envoi, les mails programmés sont traités et notés comme envoyés, mais aucun ne part et Twenty n'est pas modifié."],
  ["Envois suspendus (paused)", "Plus aucun mail ne part. Ce qui est programmé est conservé."],
  ["Programmé (pending)", "Mail prêt, en attente de la prochaine heure d'envoi."],
  ["Contact suspendu", "Ce contact ne reçoit plus rien (automatiquement quand il répond, ou à la main)."],
  ["Adresse invalide (hard bounce)", "Le serveur du destinataire a refusé le mail : le contact passe en suivi manuel (isAutoHandled=false dans Twenty)."],
  ["Suivi automatique / manuel", "isAutoHandled dans Twenty : seuls les prospects en suivi automatique reçoivent la séquence."],
  ["Maximum par jour (dailyCap)", "Nombre de mails envoyés par jour, tous types confondus. Les relances passent en priorité."],
  ["Écart entre deux mails (jitter)", "Délai aléatoire entre deux envois."],
  ["Envoi interrompu (interrupted)", "Le worker s'est arrêté pendant l'envoi : le mail est peut-être parti, vérifier avant « Relancer l'envoi »."],
  ["Ne plus contacter (suppression)", "Liste d'exclusion : une adresse ou un domaine entier. Bloque séquence et campagnes, y compris les mails déjà programmés."],
  ["Période sans envoi", "Dates (vacances scolaires…) pendant lesquelles aucun mail ne part ; réglées dans Séquence → Rythme d'envoi. Les mails programmés attendent la reprise."],
  ["Anciennes URLs", "/mailing/queue et /mailing/log redirigent vers /mailing/envois."],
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
          <li>Quitter le mode simulation, ou reprendre des envois suspendus (de vrais mails partiraient aux écoles).</li>
          <li>« Passer en client », « Réactiver » une adresse invalide, ou « Programmer la campagne ».</li>
          <li>Modifier un mail de la séquence, un bloc, les heures d&apos;envoi, le maximum par jour ou les réglages SMTP / IMAP / Twenty.</li>
          <li>Envoyer un test à une autre adresse que celle de l&apos;utilisateur.</li>
          <li>Ajouter ou retirer une entrée de « Ne plus contacter », ou cliquer « Ne plus contacter » sur une école.</li>
          <li>« Relancer l&apos;envoi » d&apos;un mail marqué « Envoi interrompu ».</li>
        </ul>
        <p className="text-sm text-fg-muted">
          Autorisé sans demander : lire toutes les pages, filtrer, rechercher (bouton « Rechercher une école » ou Ctrl+K, qui ouvre
          la fiche), prévisualiser un mail de test. En cas de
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
