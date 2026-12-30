# Posty

Application web personnelle de **prospection email**, qui remplace le workflow n8n de mailing :

- séquence automatique en trois mails (premier contact, deux relances) pilotée par Twenty CRM ;
- campagnes ponctuelles ;
- archivage IMAP ;
- détection des bounces et des réponses ;
- signature HTML et page de test d'envoi de bout en bout.

## Développement local

```bash
# 1. Installer les dépendances
npm install

# 2. Copier l'exemple d'env et remplir les valeurs
cp .env.example .env

# 3. Générer le hash du mot de passe (encodé en base64 pour la compatibilité env)
npm run hash-password -- "monMotDePasse"
# → colle la ligne AUTH_PASSWORD_HASH=... dans .env

# 4. Générer le secret de session
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"

# 5. Lancer Mongo (one-liner docker si tu n'en as pas)
docker run -d --name posty-mongo -p 27017:27017 mongo:7

# 6. Lancer les deux services (deux terminaux)
npm run dev        # web    → http://localhost:3000
npm run worker     # worker → tick toutes les 60 s
```

⚠️ Si ton `.env` pointe sur la base et le Twenty de production, `npm run worker` enverra de vrais mails dès qu'un créneau s'ouvre (sauf si `dryRun` est actif dans `/mailing/settings`).

## Contrôles avant commit

```bash
npm run typecheck && npm run lint && npm test
```

Les trois doivent passer, sinon on ne pousse pas.

## Déploiement (Coolify)

- **Une seule image Docker** (`Dockerfile` à la racine) qui lance le web et le worker (`docker-entrypoint.sh`).
- Variables d'env : voir `.env.example`. Tous les secrets restent côté Coolify.
- `TZ=Europe/Paris` (ceinture et bretelles : les calculs sont déjà ancrés sur Europe/Paris via Luxon).
- Migrations one-shot : voir `docs/lots/` (ex. `npm run migrate:queue-active -- --apply` au lot 12).

## Checklist délivrabilité (CDC-02 §10)

À valider **avant** le premier envoi réel, indépendamment du code :

- [ ] **SPF** publié sur le domaine expéditeur. Il inclut le serveur SMTP sortant.
- [ ] **DKIM** : tous les envois sont signés, la clé publique est publiée, la signature a été vérifiée sur un mail de test.
- [ ] **DMARC** publié : au minimum `p=none` pour observer, puis `p=quarantine`.
- [ ] Corps des mails en **texte brut**. Seule la signature peut être en HTML (`multipart/alternative`, partie texte toujours présente).
- [ ] **Aucun pixel de suivi, aucun lien raccourci.**
- [ ] Volume plafonné (`dailyCap`), jitter aléatoire entre envois.
- [ ] Arrêt immédiat sur bounce et sur réponse (§8 CDC-02).
- [ ] Rendu vérifié avec `/mailing/test` (vraie boîte Gmail et Outlook).

## Structure

Voir `CLAUDE.md` (contraintes de code, arborescence) et `docs/CDC-posty-02-mailing.md` (spécification).
