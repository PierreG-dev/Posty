# CLAUDE.md — Posty

Ce fichier est chargé automatiquement au début de chaque session Claude Code.
Il est la mémoire du projet. Il DOIT rester court : le CDC (`docs/CDC-posty-02-mailing.md`) est la référence détaillée, `docs/lots/` l'historique des livraisons.

## Ce qu'est Posty

Application web mono-utilisateur de **prospection email**, qui remplace un workflow n8n :

- séquence automatique (step 0 → relances 1 et 2), pilotée par les champs Twenty CRM ;
- campagnes ponctuelles ;
- archivage IMAP, détection des bounces et des réponses ;
- signature HTML, page de test d'envoi de bout en bout (`/mailing/test`).

Le module LinkedIn a été retiré au lot 13. Ses collections Mongo (`posts`, `themes`, `slots`, `assets`, `publications`) peuvent subsister en base : elles sont ignorées.

## Architecture

- `src/modules/mailing/` : tout le métier.
- `src/modules/shared/` : couche basse (db, auth, pushover, logger, luxon, settings, locks, anthropic, ui).
- **`shared/` n'importe JAMAIS `mailing/`.** C'est garanti par `no-restricted-imports` (`.eslintrc.json`) et par `tests/architecture.test.ts`.

## Contraintes de code

- **TypeScript strict**, `noUncheckedIndexedAccess`, aucun `any` (règle ESLint bloquante).
- **Aucune logique métier dans les composants React ni dans les route handlers.** Les routes valident avec zod et délèguent aux `services/`.
- **Aucun secret en dur.** Tout passe par `.env` (`.env.example` à jour) ou par Mongo.
- **Les secrets ne vont jamais au navigateur** : `getMailSettingsForUi`, `getPushoverStatus`. Un mot de passe vide au PUT signifie « inchangé ».
- Hash du mot de passe : **argon2id**, stocké **base64-wrappé** dans `AUTH_PASSWORD_HASH` (le format PHC contient des `$` qui cassent l'interpolation shell/docker-compose).

## Invariants mailing (ne pas casser)

- **Rendu figé à l'enfilement** : ce qui est en `mail_queue` est ce qui partira. Seule exception, la **signature**, ajoutée à l'envoi (`composeMessage`).
- **Anti-doublon** : index uniques partiels `{ kind, active: true }`. Une entrée `cancelled` passe à `active=false`, ce qui libère le step.
- **Une entrée `sending` orpheline passe en `failed`**, jamais en `pending` (risque de double envoi).
- **Twenty n'est patché que sur les champs déjà écrits par n8n**, uniquement pour une séquence, et hors dryRun.
- **Mails de test** (drapeau `test`) : jamais de PATCH Twenty. Ils sont exclus du quota, des stats et du matching réponses/bounces. Toute nouvelle requête sur `mail_log` ou `mail_queue` qui compte ou rattache des envois doit filtrer `test: { $ne: true }`.
- **« Ne plus contacter »** (`mail_suppressions`, adresse ou `@domaine`) est vérifié à la programmation (`enqueueSequence`, audience des campagnes) **et** juste avant l'envoi (`processEntry`). Tout nouveau chemin d'envoi doit faire les deux, sur une adresse **unique et normalisée** (`bareEmail`) et en passant le `companyId`. Les mails de test ne sont pas concernés.
- **Toute lecture Twenty « de tous les contacts » passe par `listAllCompanies`** : la pagination Twenty fait environ 60 éléments par page.

## Design system

- Tokens couleurs : CSS variables dans `src/app/globals.css`, exposées à Tailwind par `tailwind.config.ts`. Ne pas hard-coder de hex ailleurs.
- Palette : `bg #0B0F14`, `surface #121820`, `accent #FFB020` (ambre = file en attente). Statuts : `draft #6E7681`, `queued #FFB020`, `scheduled #58A6FF`, `published #3FB950`, `failed #F85149`.
- Typo : Geist Sans (UI) + JetBrains Mono (données, horodatages, identifiants). **La distinction sans/mono porte du sens.**
- Icônes : lucide-react uniquement, stroke 1.5.
- Feedback : `useFeedback()` (`shared/ui/feedback.tsx`) pour les confirmations et les toasts. **Jamais `alert()` ni `confirm()` natifs.**
- **Utilisable par un agent navigateur** (Claude in Chrome / Cowork) :
  - chaque contrôle a un nom accessible (`Field` relie label et input, `aria-label` sur les icônes et les recherches) ;
  - chaque page a un `metadata.title` ;
  - l'état filtrable est dans l'URL ;
  - les erreurs restent affichées.
  - `/mailing/guide` documente les pages, les paramètres d'URL et les actions interdites sans accord. **Le tenir à jour** quand une page ou un paramètre change.
- Navigation : les entrées de la sidebar (groupées) sont dans `mailing/ui/nav.tsx`, les compteurs et la pastille de mode sont calculés dans `app/(dashboard)/layout.tsx`.
- **Vocabulaire métier à l'écran** : tout libellé vient de `mailing/domain/labels.ts`. On écrit « Premier mail / Relance 1 », « Mode simulation », « Programmé », « Suivi manuel », « Adresse invalide ». Jamais `step`, `dryRun`, `pending` ou `isAutoHandled`, sauf en infobulle (`TECH_TERM`).
- `/mailing/envois` réunit l'ancienne File et l'ancien Journal (`?vue=`, `?type=`, voir `domain/envois.ts`). `/mailing/queue` et `/mailing/log` ne sont plus que des redirections.

## Fuseau horaire — règle dure

- Toutes les dates sont **stockées en UTC** dans MongoDB.
- Tous les calculs de créneaux se font **en `Europe/Paris` via Luxon** (`src/modules/shared/luxon`), **quel que soit le fuseau du conteneur**.
- `TZ=Europe/Paris` est forcé dans l'env (ceinture et bretelles).
- **`toLocaleString()` est interdit côté UI.** Utiliser `formatParis`.

## Auth

- Mono-utilisateur : mot de passe unique argon2id, session en cookie JWT HS256 (`SESSION_SECRET`), httpOnly/secure/sameSite=lax.
- Rate limit sur `/api/auth/login` : 5 essais / 15 min, en mémoire (à migrer en Mongo si le web passe un jour en multi-replica).
- Le middleware protège tout sauf `/login` et `/api/auth/*`. **Pas de NextAuth.**

## Commandes

```
npm run dev           # web
npm run worker        # worker (tick node-cron toutes les 60 s + jobs 5h/6h/7h + check santé horaire)
npm run build         # build Next + worker (dist-worker/)
npm run typecheck     # tsc --noEmit
npm run lint          # next lint (inclut la garde shared → mailing)
npm test              # vitest run
npm run hash-password -- <pwd>   # génère la ligne AUTH_PASSWORD_HASH=... pour .env
npm run check:connections        # teste SMTP / IMAP / Twenty (config enregistrée), mémorise le résultat
```

**Avant tout commit** : `npm run typecheck && npm run lint && npm test`.

⚠️ Le `.env` local peut pointer sur la base et le Twenty de **production** : ne pas lancer le worker ni un envoi de test sans le vérifier.

## Arborescence

```
src/
  app/
    login/                        page + form ; /api/auth/login, logout
    (dashboard)/mailing/          aujourd'hui, inbox (Réponses), envois, sequence, campaigns, contacts, test, settings, guide
    api/mailing/                  routes mailing (zod → services)
    api/settings/pushover/        config + test Pushover
  middleware.ts                   redirige vers /login si pas de session
  modules/
    mailing/
      domain/                     types, schémas zod, règles pures (signature, job-runs, test-mail…)
      services/                   send-tick, eligibility-tick, enqueue, imap-inspect, test-mail…
      repositories/               accès Mongo
      twenty/                     client HTTP Twenty isolé, mockable (+ list-all)
      ui/                         composants client
    shared/
      db/ auth/ pushover/ logger/ luxon/ locks/ settings/ anthropic/ ui/
      env.ts                      zod, lu à la 1re lecture
worker/
  index.ts                        planification (cron Europe/Paris)
  jobs/                           mailing-send, mailing-eligibility, mailing-imap-inspect, mailing-backfill-greetings
scripts/                          one-shots (migrate-queue-active, compare-with-n8n, mailing-force-send, debug-*)
tests/
docs/
  CDC-posty-02-mailing.md
  RUNBOOK.md
  lots/                           un rapport par lot livré
```
