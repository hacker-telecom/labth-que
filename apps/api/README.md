# @aube/api — API et worker d'AUBE NOUVELLE ARCHIVES

NestJS 12, TypeScript 6, ESM, Node.js 24, PostgreSQL (pgvector) via Drizzle ORM.

## Socle HTTP

| Élément | Comportement |
|---|---|
| Préfixe | Toutes les routes sous `/api`. |
| Documentation | Swagger sur `/api/docs`, OpenAPI sur `/api/openapi.json` (désactivés par défaut en production). |
| Santé | `/api/health/live` (le processus répond) et `/api/health/ready` (PostgreSQL et Redis joignables, 503 sinon). |
| Erreurs | Format unique `{ statusCode, code, message, details?, requestId }`, messages en français. Les erreurs de contraintes PostgreSQL deviennent des 409/422 avec le nom de la contrainte, jamais le SQL. Aucune pile d'appels ni détail interne n'est renvoyé. |
| Erreurs métier | Lever `AppException(statut, CODE, 'Message en français.')` : le code et le message sont transmis tels quels. Toute autre exception reçoit un message générique. |
| Validation | Schémas Zod sur les paramètres : `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`. Erreurs `VALIDATION_ERROR` détaillées champ par champ. |
| Journaux | JSON (pino), lisibles en développement. Identifiant de requête dans `X-Request-Id` (repris de Nginx s'il est sûr). Ni cookies, ni en-tête `Authorization`, ni corps de requête, ni IP client. |
| Sécurité HTTP | helmet (CSP stricte, `frame-ancestors 'none'`, `nosniff`, `no-referrer`), `X-Powered-By` retiré, CORS fermé par défaut, corps JSON limité (`JSON_BODY_LIMIT`). HSTS posé par Nginx. |
| Limitation | `RATE_LIMIT_PER_MINUTE` requêtes par minute et par IP, compteurs partagés dans Redis ; repli en mémoire si Redis est indisponible. `@Throttle()` pour des limites plus strictes, `@SkipThrottle()` pour les exclure. |
| Configuration | Variables validées au démarrage (`src/config/env.ts`) ; en cas d'erreur, la liste des variables fautives s'affiche sans leurs valeurs. En production, l'API refuse de se connecter avec le rôle propriétaire ou superutilisateur. |

Tests : `npm test` (unitaires), `npm run test:e2e` (application réelle, PostgreSQL et Redis requis).

## Base de données

| Commande | Rôle |
|---|---|
| `npm run db:migrate` | Applique les migrations (`DATABASE_MIGRATION_URL`, rôle propriétaire). |
| `npm run db:seed:system` | Synchronise rôles et permissions. Idempotent, à lancer à chaque déploiement. |
| `npm run db:seed:demo` | Charge la structure de **démonstration** (tout est marqué `[DÉMO]`). Refusé si `NODE_ENV=production`. |
| `npm run db:seed:demo -- --remove` | Supprime la démonstration ; échoue sans rien supprimer si de vraies données en dépendent. |
| `npm run db:generate` | Génère une migration SQL après modification de `src/database/schema/`. |
| `npm run test:db` | Tests d'intégration sur une base PostgreSQL réelle, recréée à chaque exécution. |

### Rôles PostgreSQL

- `aube_owner` possède le schéma et n'est utilisé que pour les migrations.
- `aube_app` est utilisé par l'API et le worker. Il ne peut ni créer de table, ni modifier ou supprimer le journal d'audit, ni supprimer les paramètres IA.

Les deux rôles et l'extension `vector` sont créés par `infra/postgres/init/01-roles-and-extensions.sh` (superutilisateur, une seule fois).

### Ajouter ou modifier une table

1. Modifier `src/database/schema/*.ts`.
2. `npm run db:generate -- --name=description_courte`, puis **relire le SQL généré**.
3. Les triggers, fonctions et vues s'écrivent dans une migration manuelle : `npx drizzle-kit generate --custom --name=...`.
4. `npm run test:db`.

Les migrations déjà appliquées quelque part ne se modifient jamais : on en ajoute une nouvelle.

### Règles garanties par la base (testées dans `test/db/`)

- Aucune suppression en cascade de données pédagogiques : une filière, une matière ou un document référencés ne peuvent pas être supprimés (archivage à la place).
- Un corrigé IA porte toujours son modèle, ne change jamais de catégorie, et aucun corrigé ne peut devenir IA.
- Les transitions de modération sont contrôlées ; un refus ou une demande de correction exige un motif ; une seule contribution ouverte par cible.
- Le journal d'audit est en ajout seul, même pour le propriétaire du schéma.
- La recherche plein texte (français, sans accents) est maintenue par triggers, y compris après OCR ou renommage d'une matière ou d'une filière.
- La vue `public_document_chunks` est la seule source autorisée pour l'assistant public : documents publiés, version courante, corrigés publiés hors IA.
