# AUBE NOUVELLE ARCHIVES

Bibliothèque numérique universitaire de l'Université Aube Nouvelle (U-AUBEN) : anciens sujets de devoirs, examens, TP, TD et leurs corrigés, avec recherche plein texte, recherche sémantique et assistant pédagogique.

> **État : en développement.** Phases 1 à 5 sur 11 terminées : architecture, base de données, socle de l'API, socle du portail, connexion et gestion de la structure universitaire. Rien n'est encore déployable. Suivi détaillé : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Structure

```
apps/api/     API NestJS et worker (base de données, règles métier)
apps/web/     Portail Next.js 16 (public et administration)
tools/        Génération des types du client web depuis l'OpenAPI de l'API
infra/        Initialisation PostgreSQL ; Docker, Nginx et sauvegardes (à venir, phase 11)
docs/         Architecture (ARCHITECTURE.md) et design system (DESIGN.md)
```

## Démarrage (développement)

Prérequis : Node.js 24 (npm 11), PostgreSQL 16 ou 17 avec les extensions pgvector, unaccent, pg_trgm et citext, Redis 7.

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
npm run dev -w @aube/web              # portail sur http://localhost:3001
                                      # connexion : /connexion ; administration : /admin
```

Après une modification des routes de l'API, régénérer le contrat du client web :

```bash
npm run openapi:export -w @aube/api && npm run generate -w @aube/openapi-types
```

Tests du portail : `npm test -w @aube/web` (composants) et `npm run test:e2e -w @aube/web` (Playwright avec le Google Chrome installé ; démarre l'API compilée et le build du portail, PostgreSQL et Redis requis).
