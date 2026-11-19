# @aube/api — API et worker d'AUBE NOUVELLE ARCHIVES

NestJS 12, TypeScript 6, ESM, Node.js 24, PostgreSQL (pgvector) via Drizzle ORM.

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
