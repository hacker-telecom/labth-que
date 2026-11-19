# AUBE NOUVELLE ARCHIVES

Bibliothèque numérique universitaire de l'Université Aube Nouvelle (U-AUBEN) : anciens sujets de devoirs, examens, TP, TD et leurs corrigés, avec recherche plein texte, recherche sémantique et assistant pédagogique.

> **État : en développement.** Phases 1 à 3 sur 11 terminées (architecture, base de données, socle de l'API). Rien n'est encore déployable. Suivi détaillé : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Structure

```
apps/api/     API NestJS et worker (base de données, règles métier)
apps/web/     Portail Next.js (à venir, phase 4)
infra/        Initialisation PostgreSQL ; Docker, Nginx et sauvegardes (à venir, phase 11)
docs/         Architecture et documentation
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

npm run test:db -w @aube/api          # tests d'intégration de la base
npm run test:e2e -w @aube/api         # tests de bout en bout de l'API (PostgreSQL + Redis)

npm run start:dev -w @aube/api        # API sur http://localhost:3000/api
                                      # documentation : http://localhost:3000/api/docs
```
