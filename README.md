# AUBE NOUVELLE ARCHIVES

Bibliothèque numérique universitaire de l'Université Aube Nouvelle (U-AUBEN) : anciens sujets de devoirs, examens, TP, TD et leurs corrigés, avec recherche plein texte, recherche sémantique et assistant pédagogique.

> **État : en développement.** Phase 2 sur 11 terminée (base de données). Rien n'est encore déployable. Suivi détaillé : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Structure

```
apps/api/     API NestJS et worker (base de données, règles métier)
apps/web/     Portail Next.js (à venir, phase 4)
infra/        Initialisation PostgreSQL ; Docker, Nginx et sauvegardes (à venir, phase 11)
docs/         Architecture et documentation
```

## Démarrage (développement)

Prérequis : Node.js 24 (npm 11), PostgreSQL 16 ou 17 avec les extensions pgvector, unaccent, pg_trgm et citext.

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
```
