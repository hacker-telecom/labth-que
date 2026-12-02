# AUBE NOUVELLE ARCHIVES

Bibliothèque numérique universitaire de l'Université Aube Nouvelle (U-AUBEN) : anciens sujets de devoirs, examens, TP, TD et leurs corrigés, avec recherche plein texte, recherche sémantique et assistant pédagogique.

> **État : en développement.** Utilisable pour des tests : [`deploy/LISEZMOI.md`](deploy/LISEZMOI.md) explique comment le lancer avec Docker sur un ordinateur et obtenir un lien public https. Installation sur un serveur permanent : phase 11. Suivi détaillé : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Ce qui fonctionne

| Pour qui | Fonction |
|---|---|
| Visiteurs, sans compte | Recherche dans le texte des sujets (y compris scannés ou photographiés), filtres par filière, type d'épreuve et année ; parcours par filière et matière ; page de chaque sujet avec visionneuse (texte sélectionnable), téléchargement ; signalement d'une erreur. |
| Administration | Connexion, structure universitaire (établissements, filières, niveaux, semestres, matières, tronc commun) ; dépôt de sujets (PDF, Word, photo) avec analyse antivirus, extraction du texte et OCR, suivi du traitement en direct ; doublons détectés ; modification, remplacement du fichier, archivage et restauration ; traitement des signalements ; journal d'audit. |

Pas encore réalisé : corrigés, comptes étudiants et contributions, assistant IA, installation sur serveur.

## Structure

```
apps/api/     API NestJS et worker (base de données, règles métier)
apps/web/     Portail Next.js 16 (public et administration)
tools/        Génération des types du client web depuis l'OpenAPI de l'API
deploy/       Mise en ligne de test : images Docker, Compose, Nginx, tunnel, scripts de lancement
infra/        Initialisation PostgreSQL ; serveur permanent et sauvegardes (à venir, phase 11)
docs/         Architecture (ARCHITECTURE.md) et design system (DESIGN.md)
```

## Démarrage (développement)

Prérequis : Node.js 24 (npm 11), PostgreSQL 16 ou 17 avec les extensions pgvector, unaccent, pg_trgm et citext, Redis 7, un stockage compatible S3, et pour le worker : `poppler-utils`, `tesseract-ocr-fra`, `tesseract-ocr-eng`, `libreoffice-writer-nogui` (ClamAV en production).

```bash
npm ci
cp .env.example .env        # puis renseigner les mots de passe

# Une seule fois, en superutilisateur PostgreSQL :
#   crée les rôles aube_owner / aube_app, la base et l'extension vector
set -a; . ./.env; set +a
PGHOST=localhost PGPASSWORD=<mot de passe superutilisateur> bash infra/postgres/init/01-roles-and-extensions.sh

npm run db:migrate -w @aube/api
npm run db:seed:system -w @aube/api
npm run db:seed:demo -w @aube/api     # facultatif : structure d'exemple marquée [DÉMO]

# Premier administrateur (mot de passe demandé sans écho, 10 caractères au moins) :
npm run admin:create -w @aube/api -- --email prenom.nom@exemple.bf --first-name Prénom --last-name Nom

npm run test:db -w @aube/api          # tests d'intégration de la base
npm run test:e2e -w @aube/api         # tests de bout en bout de l'API (PostgreSQL + Redis)

npm run start:dev -w @aube/api        # API sur http://localhost:3000/api
                                      # documentation : http://localhost:3000/api/docs
npm run worker:dev -w @aube/api       # worker : antivirus, texte, OCR, publication
npm run dev -w @aube/web              # portail sur http://localhost:3001
                                      # connexion : /connexion ; administration : /admin
```

Après une modification des routes de l'API, régénérer le contrat du client web :

```bash
npm run openapi:export -w @aube/api && npm run generate -w @aube/openapi-types
```

Tests du portail : `npm test -w @aube/web` (composants) et `npm run test:e2e -w @aube/web` (Playwright avec le Google Chrome installé ; démarre l'API et le worker compilés, le build du portail et un émulateur S3 `moto_server` ; PostgreSQL, Redis et les outils du worker requis).
