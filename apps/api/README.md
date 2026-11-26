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

## Authentification et permissions

| Élément | Fonctionnement |
|---|---|
| Mots de passe | Argon2id natif de Node.js 24 (`crypto.argon2`), paramètres OWASP (19 Mio, 2 passes), format PHC standard. Mise à niveau automatique à la connexion si les paramètres sont renforcés. |
| Sessions | Jeton aléatoire de 256 bits dans un cookie `httpOnly`, `SameSite=Lax` (`__Host-aube_session` et `Secure` en production). La base ne garde que son empreinte SHA-256. Expiration après `SESSION_IDLE_DAYS` d'inactivité, au plus `SESSION_MAX_DAYS` ; révocation immédiate (déconnexion, compte suspendu). |
| CSRF | « Fetch Metadata » (`Sec-Fetch-Site`) puis en-tête `Origin` comparé à `APP_ORIGIN` pour toute requête qui modifie des données. |
| Connexion | Même réponse pour une adresse inconnue et un mauvais mot de passe, en temps comparable. Blocage après `LOGIN_MAX_FAILURES` échecs par compte **et** par adresse IP (un campus derrière une seule IP n'est pas bloqué en entier), plus une limite large par IP. |
| Permissions | `@RequirePermissions('academic.manage')` sur un contrôleur ou une route : 401 sans session, 403 sans permission. Catalogue : `src/modules/rbac/permissions.ts`. Une route sans décorateur est publique. |
| Journal | `AuditService.record(…, tx)` dans la transaction de l'opération : connexions, déconnexions, toute modification de la structure (état avant et après). |
| Premier administrateur | `npm run admin:create -- --email … --first-name … --last-name …` (mot de passe sans écho, ou `AUBE_ADMIN_PASSWORD`). En production : `node dist/scripts/create-admin.js` avec les mêmes options. |

## Structure universitaire

- Public : `GET /api/academic/tree` (établissements et filières visibles), `GET /api/academic/programs/:faculte/:filiere` (niveaux, semestres, matières).
- Administration (`academic.manage`) : `GET /api/admin/academic/structure`, création et modification par type, `POST …/:type/:id/archive|restore`, `GET …/:type/:id/impact`, `DELETE …/:type/:id`.
- Suppression : refusée (`409 DELETE_BLOCKED`, analyse d'impact dans `details`) si un sujet perdait son classement ; une matière de tronc commun encore rattachée ailleurs ne bloque pas. Les rattachements de matières sont supprimés avec l'élément. L'archivage reste toujours possible.

## Bibliothèque de documents

### Routes

- Public : `GET /api/documents` (recherche et filtres), `GET /api/documents/:id`, `GET /api/documents/:id/file` (`?variant=original`, `?download=1`), `POST /api/documents/:id/reports` (sans compte, 5 par heure et par IP).
- Administration (`documents.manage`) : `GET|POST /api/admin/documents` (dépôt en `multipart/form-data`, champ `file`), `GET|PATCH /api/admin/documents/:id`, `POST …/:id/versions`, `…/:id/publish`, `…/:id/archive`, `…/:id/restore`, `…/:id/reprocess`, `GET …/:id/versions/:versionId/file`.
- Signalements (`reports.handle`) : `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`.

### Dépôt

| Contrôle | Comportement |
|---|---|
| Type réel | PDF, DOCX, JPEG, PNG, reconnus par leurs octets (pas l'extension). Sinon `415 UNSUPPORTED_FILE_TYPE`, rien n'est stocké. |
| Taille | `UPLOAD_MAX_MB` (25 Mo par défaut), sinon `413`. |
| Classement | La matière doit être enseignée au semestre choisi dans au moins une filière (`422 SUBJECT_NOT_OFFERED`). Un sujet de tronc commun apparaît dans toutes ses filières. |
| Doublons | Fichier identique (SHA-256) : `409 DUPLICATE_FILE` avec le document existant, sauf `allowDuplicate=true`. Titres proches : renvoyés dans `similar`, à titre d'avertissement. |
| Publication | `publish=true` (défaut) : publié automatiquement **après** analyse et extraction ; `false` : brouillon. |

### Traitement (worker)

Processus séparé : `npm run worker:dev` (développement), `node dist/worker.js` (production). Il consomme la file BullMQ `ingestion` (3 tentatives, attente exponentielle).

1. **Antivirus** : flux `INSTREAM` vers clamd. Fichier infecté : effacé du stockage, statut `INFECTED` avec la signature, document refusé, entrée au journal. ClamAV injoignable : nouvelle tentative, puis `ERROR` — le fichier n'est jamais servi.
2. **Extraction** : texte des PDF par page (`pdftotext`). PDF scanné (moins de 40 caractères utiles par page) : OCR Tesseract page par page, et un PDF interrogeable remplace l'original pour la visionneuse. DOCX : converti en PDF par LibreOffice pour la visionneuse. Images : OCR.
3. **Promotion** : la nouvelle version devient courante, le document est publié si demandé. Un échec d'extraction n'empêche pas la publication (document lisible, mais non trouvable par son contenu) ; `reprocess` relance le traitement.

Outils système nécessaires sur la machine du worker : `poppler-utils`, `tesseract-ocr-fra`, `tesseract-ocr-eng`, `libreoffice-writer-nogui`.

### Consultation

- Recherche : plein texte en français sans accents (titre, matière, filières, enseignant, mots-clés, texte extrait et OCR), tolérance aux fautes sur le titre, extrait avec les termes trouvés entre `[[ ]]`. Filtres : établissement, filière, niveau, semestre, matière, type d'évaluation, année d'examen, année universitaire, enseignant.
- Fichiers : lecture par plages HTTP (`Range`, réponse 206) pour la visionneuse, `Content-Security-Policy: sandbox` pour qu'un PDF ne puisse exécuter aucun script, compteur de téléchargements incrémenté une seule fois par téléchargement.
- Seuls les documents publiés, non archivés, dont la version courante est saine (ou non analysée en développement) sont visibles.

Tests : `test/e2e/documents.e2e-spec.ts` (vrais fichiers PDF, PDF scanné, DOCX, PNG dans `test/fixtures/`, worker réel, faux serveur clamd, émulateur S3 moto).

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
