# AUBE NOUVELLE ARCHIVES — Dossier d'architecture (Phase 1)

> Statut : **validé le 19 novembre 2026**, mis à jour à l'issue de la phase 6 (voir « Écarts par rapport à la proposition initiale »).
> Versions vérifiées le même jour sur le registre npm et les dépôts Ubuntu.

### Écarts par rapport à la proposition initiale

| Sujet | Proposé | Retenu | Raison |
|---|---|---|---|
| ORM | Prisma 7.10.1 | **Drizzle ORM 0.45.4** (drizzle-kit 0.31.11) | Prisma 7 télécharge son moteur de migration depuis `binaries.prisma.sh` à l'exécution : impossible à tester dans l'environnement de développement, et dépendance réseau gênante sur un serveur isolé. Drizzle est en JavaScript pur et décrit nativement ce dont le projet a besoin (type `vector`, index HNSW et GIN, index partiels, contraintes CHECK), là où Prisma impose des colonnes « Unsupported » et des index (HNSW) à maintenir en dehors de son schéma. Le cahier des charges autorise « Prisma ORM ou solution équivalente ». |
| Tests de l'API | Jest | **Vitest** | Outil par défaut du squelette officiel NestJS 12 (projet ESM). |
| Validation | class-validator | **Zod 4** via `StandardSchemaValidationPipe` | Mécanisme natif de NestJS 12 ; Swagger 12 convertit les schémas Zod en OpenAPI. |
| Limitation des requêtes | stockage Redis | stockage Redis **écrit dans le projet** (script Lua atomique), repli en mémoire si Redis tombe | Le paquet communautaire existant ne déclare pas la compatibilité avec NestJS 12. |
| Composants d'interface | shadcn/ui (CLI) | composants **écrits dans le projet** sur Radix (`radix-ui`) et `class-variance-authority` | Même approche que shadcn/ui, sans dépendre de son registre en ligne. Voir `docs/DESIGN.md`. |
| Types du client web | openapi-typescript dans le portail | outil isolé **`tools/openapi-types`** | openapi-typescript 7 exige TypeScript 5 ; l'isoler évite de forcer l'installation dans le portail, qui utilise TypeScript 6. |
| Polices | — | **auto-hébergées** (fontsource) | Aucun appel à Google Fonts. Pas de dépendance externe au chargement des pages. |
| Ordre des phases | authentification en phase 8 | **socle d'authentification avancé en phase 5** | Aucun écran d'administration n'existe sans contrôle d'accès. La phase 8 garde l'inscription, la récupération de mot de passe, le profil, les favoris et les notifications. |
| Mots de passe | bibliothèque `argon2` | **Argon2id natif de Node.js 24** (`crypto.argon2`) | Pas de module natif à compiler ; format PHC standard, donc interchangeable avec n'importe quelle bibliothèque Argon2. |
| CSRF | jeton double-soumission | **Fetch Metadata + Origin**, cookies `SameSite=Lax` | Méthode recommandée par l'OWASP ; aucun jeton à gérer côté portail. |
| Limite de connexion | par adresse IP | **par compte et par IP**, plus une limite large par IP | Tout un campus partage souvent une seule adresse publique : une limite par IP seule bloquerait tous les étudiants. |
| Tronc commun | question ouverte | **pris en charge** | Catalogue `subjects` et rattachement par `subject_offerings` (matière, filière, semestre). |
| Embeddings | dimension selon fournisseur | **1024** | Dimension commune à OpenAI text-embedding-3 (paramètre `dimensions`), Mistral `mistral-embed`, bge-m3 et multilingual-e5-large : le fournisseur peut être choisi plus tard. |
| Fichiers | colonnes dans `document_versions` | table **`files`** | Un seul pipeline (antivirus, extraction, OCR) pour les sujets et les pièces jointes de corrigés. |
| OCR | OCRmyPDF | **poppler (`pdftoppm`) + Tesseract** (sortie PDF et texte par page), `pdfunite` | Le paquet `ocrmypdf` d'Ubuntu casse avec une version récente de `pikepdf`. La chaîne retenue n'utilise que des paquets système stables et donne le même résultat : un PDF avec couche texte, page par page. |
| Quarantaine | préfixe `quarantine/` | fichier stocké sous `files/<id>/`, **jamais servi** tant que l'analyse n'est pas `CLEAN` | Un seul emplacement, pas de copie entre préfixes ; la règle « jamais servi avant analyse » est appliquée par l'API et testée. Un fichier infecté est **effacé** du stockage. |
| Visionneuse | react-pdf | **`pdfjs-dist` directement** ; worker, polices et décodeurs copiés dans `public/pdfjs/` au build | Une dépendance de moins ; pages dessinées à l'approche de l'écran et fichier lu par plages HTTP (lent réseau) ; couche de texte pour la sélection et les lecteurs d'écran ; aucune ressource chargée depuis un autre site. |
| Mise en ligne de test | — | **`deploy/`** : Compose complet (SeaweedFS pour le stockage S3, Valkey pour la file), lancé par un script qui ouvre un tunnel Cloudflare temporaire (`trycloudflare.com`) | Permet de faire tester l'application sans serveur ni domaine. `TRUST_PROXY=2` (tunnel puis Nginx) ; le portail transmet `X-Forwarded-For` à l'API pour que les limites restent par visiteur. Le worker attend que ClamAV réponde avant de traiter un fichier. |
| Antivirus en développement | — | statut **`SKIPPED`** si `CLAMAV_HOST` est absent ; obligatoire en production | Permet de développer sans ClamAV sans jamais afficher un fichier comme « analysé ». |
| Stockage objet | MinIO | **tout service S3** ; choix du serveur reporté à la phase 11 | MinIO a cessé de distribuer son édition communautaire (images Docker retirées fin 2025, projet archivé en 2026). Le code n'utilise que l'API S3 standard : Garage, SeaweedFS, RustFS ou un S3 hébergé conviennent sans modification. Tests sur l'émulateur moto. |

---

## 0. État des lieux

| Élément | Constat |
|---|---|
| Dépôt cible proposé | `hacker-telecom/labth-que` (« labthèque » : GitHub a remplacé le `è` par `-`). Contient un seul commit et un README d'une ligne. Rien à préserver. |
| Autres dépôts du compte | Sans rapport avec ce projet (messagerie, filtrage LBC/FT) ou vides. |
| Environnement de développement de Claude | Linux, Node 22 (Node 24 installable), Python 3.13, Docker 29, PostgreSQL 16 + pgvector 0.6, Redis, Tesseract (français), poppler, LibreOffice, OCRmyPDF et ClamAV installables par apt. |

### Limites de l'environnement de développement (impact sur les tests)

L'environnement de travail de Claude n'accède qu'aux registres npm, PyPI, apt et à GitHub. Conséquences concrètes :

| Limite | Conséquence | Parade |
|---|---|---|
| Docker Hub inaccessible | Les images Docker (Postgres, MinIO, Redis, ClamAV, Node) ne peuvent pas être construites ici. | L'application est testée **en natif** (PostgreSQL, Redis, Tesseract installés localement). Les Dockerfile et le `docker-compose.yml` sont écrits mais **leur premier lancement réel se fera sur votre serveur** ; je vous fournirai la procédure de vérification. |
| MinIO non téléchargeable | Pas de MinIO local. | Le stockage passe par l'API S3 standard ; il est testé contre un émulateur S3 (moto, depuis PyPI). |
| Signatures ClamAV non téléchargeables | Pas d'analyse antivirus réelle ici. | Client du protocole clamd (`INSTREAM`) testé contre un faux serveur clamd qui reconnaît la chaîne de test EICAR ; vérification réelle sur serveur avec le fichier EICAR. |
| APIs d'IA (OpenAI, Mistral…) et Hugging Face inaccessibles | Pas d'appel réel à un modèle, pas de téléchargement de modèle d'embeddings. | Fournisseur factice déterministe pour les tests automatisés, **clairement nommé comme tel**. Le premier appel réel se fera avec votre clé, sur votre serveur. |

Chaque fonctionnalité non vérifiable ici sera signalée comme telle dans les comptes rendus de phase.

---

## 1. Architecture technique retenue

```
                         Internet (HTTPS)
                               │
                        ┌──────▼──────┐
                        │    Nginx    │  TLS (Let's Encrypt), en-têtes de sécurité,
                        │             │  limite de taille, cache statique
                        └──┬───────┬──┘
                /          │       │  /api/*
           ┌───────────────▼┐     ┌▼────────────────┐
           │  web (Next.js) │────►│  api (NestJS)   │  REST + Swagger, auth, RBAC,
           │  SSR + client  │     │                 │  validation, audit
           └────────────────┘     └─┬──────┬──────┬─┘
                                    │      │      │ files de tâches (BullMQ)
                     ┌──────────────▼┐  ┌──▼───┐ ┌▼──────────────────────┐
                     │ PostgreSQL 17 │  │Redis │ │ worker (NestJS, même  │
                     │ + pgvector    │  │      │ │ code que l'API)       │
                     │ + FTS français│  └──────┘ │ antivirus → extraction│
                     └───────────────┘           │ → OCR → découpage →   │
                                                 │ embeddings            │
                     ┌───────────────┐           └──┬──────────┬─────────┘
                     │ MinIO (S3)    │◄─────────────┘          │
                     │ fichiers      │                  ┌──────▼──────┐
                     └───────────────┘                  │ ClamAV      │
                                                        └─────────────┘
                     Fournisseur IA externe (appelé uniquement par api/worker, jamais par le navigateur)
```

### Choix principaux et justification

| Sujet | Choix | Pourquoi |
|---|---|---|
| Forme de l'application | **Monolithe modulaire** (une API NestJS) + un **worker** issu du même code | La charge d'une bibliothèque universitaire ne justifie pas des microservices. Le worker isole les traitements lourds (OCR, LibreOffice, embeddings) pour qu'ils ne ralentissent pas l'API. On peut multiplier les workers si la charge augmente. |
| Frontend | **Next.js 16** (App Router), TypeScript, Tailwind CSS 4, shadcn/ui | Les pages publiques sont rendues côté serveur (référencement, mobile sur connexions lentes). Le tableau de bord administratif est rendu côté client. |
| Backend | **NestJS 12**, Swagger, validation par schémas **Zod** (Standard Schema, natif dans NestJS 12) | Architecture modulaire native, injection de dépendances. Un même schéma Zod valide l'entrée, type le code et génère la documentation OpenAPI. Messages de validation en français. |
| Langage | **TypeScript 6.0** (pas la 7.0 récente) | La CLI NestJS 12 embarque TypeScript ~6.0. TypeScript 7 émet bien les métadonnées de décorateurs (vérifié), mais l'outillage Nest n'est pas encore aligné. Montée de version prévue plus tard. |
| Runtime | **Node.js 24 LTS** | Node 22 sort du support en avril 2027 : trop tôt pour un logiciel censé durer. |
| ORM | **Drizzle ORM 0.45.4**, versions figées | Voir « Écarts » ci-dessus. Schéma TypeScript dans `apps/api/src/database/schema/`, migrations SQL versionnées et relues. Les triggers, fonctions et vues sont dans des migrations SQL manuelles. |
| Recherche plein texte | **PostgreSQL FTS** (configuration française + `unaccent`) + `pg_trgm` (tolérance aux fautes) | Évite un service supplémentaire (Elasticsearch, Meilisearch). Suffisant jusqu'à plusieurs centaines de milliers de documents. |
| Recherche sémantique | **pgvector** (index HNSW, distance cosinus) | Les vecteurs restent dans la même base et la même transaction que les métadonnées, donc le filtre « publié uniquement » s'applique dans la même requête SQL. Les deux recherches sont combinées par fusion de rangs (RRF). |
| Stockage des fichiers | **Service S3** via `@aws-sdk/client-s3` | Compatible avec n'importe quel S3 (voir « Écarts » : MinIO). Un fichier n'est jamais servi tant que l'antivirus ne l'a pas déclaré sain. |
| Tâches asynchrones | **Redis + BullMQ** | Nécessaires : OCR, conversion DOCX, embeddings et imports en masse prennent de plusieurs secondes à plusieurs minutes. |
| Prévisualisation | **pdf.js** (`pdfjs-dist`, sans surcouche) pour tous les formats | Les DOCX sont convertis en PDF par LibreOffice (sans interface) dans le worker. On a ainsi **une seule visionneuse**, fidèle, et le PDF obtenu sert aussi à l'extraction de texte. Les images sont affichées directement. |
| OCR | **Tesseract** (français et anglais) via poppler | Ajoute une couche texte aux PDF scannés en gardant les numéros de page, indispensables pour citer les sources. |
| Formules | Markdown + **KaTeX** (remark-math / rehype-katex), assaini par rehype-sanitize | Corrigés et réponses de l'IA avec formules, sans risque XSS. |
| Authentification | **Sessions côté serveur** (cookie `httpOnly`, `Secure`, `SameSite=Lax`, stockées dans PostgreSQL) + **Argon2id** | Révocables immédiatement (déconnexion, compte suspendu), contrairement à des JWT longs. Protection CSRF : jeton double-soumission et vérification de `Origin`. Le web et l'API partagent la même origine derrière Nginx : pas de CORS. |
| Limitation des requêtes | `@nestjs/throttler` avec stockage Redis | Limites renforcées sur la connexion, l'inscription, la récupération de mot de passe, l'IA et les téléversements. |
| IA | Interfaces `LlmProvider` et `EmbeddingProvider` | Adaptateurs : Anthropic, **OpenAI-compatible** (couvre OpenAI, Mistral, Ollama ou vLLM auto-hébergés) et factice (tests). On change de fournisseur par configuration, sans reconstruire l'application. |

---

## 2. Arborescence du projet

```
labth-que/
├── apps/
│   ├── web/                              # Next.js 16
│   │   ├── src/app/
│   │   │   ├── (public)/                 # accueil, recherche, explorer/[faculte]/[filiere]…,
│   │   │   │                             # documents/[id] (visionneuse + corrigés + assistant)
│   │   │   ├── (compte)/                 # connexion, inscription, mot-de-passe-oublie,
│   │   │   │                             # profil, favoris, historique, contributions, notifications
│   │   │   ├── contribuer/               # dépôt d'un sujet ou d'un corrigé
│   │   │   └── admin/                    # tableau de bord (layout distinct)
│   │   │       ├── structure/            # facultés, filières, niveaux, semestres, matières
│   │   │       ├── documents/ corriges/ moderation/ signalements/
│   │   │       ├── utilisateurs/ roles/ ia/ journal/ parametres/
│   │   ├── src/components/ui/            # shadcn/ui
│   │   ├── src/components/{documents,search,viewer,assistant,admin}/
│   │   ├── src/lib/api/                  # client typé généré depuis l'OpenAPI de l'API
│   │   └── e2e/                          # Playwright (bureau + mobile)
│   └── api/                              # NestJS 12
│       ├── src/database/
│       │   ├── schema/                   # schéma Drizzle (un fichier par domaine)
│       │   ├── migrations/               # SQL généré + SQL manuel (extensions, triggers, vues, droits)
│       │   ├── migrate.ts                # application des migrations (rôle propriétaire)
│       │   └── seeds/                    # system.ts (rôles/permissions), demo.ts (DÉMONSTRATION)
│       ├── src/main.ts                   # point d'entrée HTTP
│       ├── src/worker.ts                 # point d'entrée worker (BullMQ)
│       ├── src/common/                   # guards, filtres d'erreurs, pipes, intercepteur d'audit
│       ├── src/modules/
│       │   ├── auth/ users/ rbac/
│       │   ├── academic/                 # facultés, filières, niveaux, semestres, matières
│       │   ├── documents/                # dépôt, versions, aperçu, téléchargement, doublons
│       │   ├── corrections/
│       │   ├── moderation/               # contributions et workflow
│       │   ├── ingestion/                # antivirus → extraction → OCR → découpage → embeddings
│       │   ├── search/
│       │   ├── ai/                       # fournisseurs, RAG, assistant, génération de corrigés
│       │   ├── favorites/ reports/ notifications/ stats/ audit/ settings/
│       │   └── infra/                    # storage (S3), antivirus (clamd), mail (SMTP)
│       └── test/                         # tests d'intégration sur une vraie base PostgreSQL
├── infra/
│   ├── docker/                           # Dockerfile.web, Dockerfile.api (cibles api / worker)
│   ├── nginx/                            # configuration HTTPS et reverse proxy
│   ├── postgres/init/                    # rôles aube_owner / aube_app, extension vector
│   └── scripts/                          # backup.sh, restore.sh, create-admin.ts
├── docker-compose.yml                    # développement
├── docker-compose.prod.yml               # production
├── .github/workflows/ci.yml              # lint, types, tests unitaires et d'intégration, build, e2e
├── .env.example
└── docs/                                 # ARCHITECTURE, INSTALLATION, EXPLOITATION (sauvegarde/restauration), API
```

Le monorepo utilise les **workspaces npm** (pas de Turborepo ni de pnpm : une dépendance de moins). Le client TypeScript du frontend est **généré depuis le Swagger de l'API** (openapi-typescript). L'API est ainsi l'unique source de vérité pour les types.

---

## 3. Schéma de la base de données

Conventions communes à toutes les tables :
- clés primaires `id uuid` (UUID v7, triables dans le temps) ;
- colonnes `created_at` et `updated_at` (`timestamptz`) ;
- archivage par `archived_at timestamptz NULL` ;
- clés étrangères en `ON DELETE RESTRICT` par défaut : une suppression ne passe jamais en cascade sur des données pédagogiques.

### 3.1 Utilisateurs et droits

| Table | Colonnes clés | Contraintes / index |
|---|---|---|
| `users` | email (`citext`), password_hash, first_name, last_name, status (`PENDING_EMAIL`, `ACTIVE`, `SUSPENDED`), teacher_verified_at, teacher_verified_by, email_verified_at, last_login_at | email unique |
| `roles` | code (`STUDENT`, `TEACHER`, `MODERATOR`, `ADMIN`), label, is_system | code unique |
| `permissions` | code (ex. `academic.manage`, `documents.publish`, `submissions.review`, `ai.configure`, `audit.read`) | code unique |
| `role_permissions` | role_id, permission_id | PK composite |
| `user_roles` | user_id, role_id, granted_by | PK composite |
| `sessions` | user_id, token_hash, ip, user_agent, expires_at, revoked_at | index (user_id), unique (token_hash) |
| `auth_tokens` | user_id, kind (`EMAIL_VERIFY`, `PASSWORD_RESET`), token_hash, expires_at, used_at | usage unique, durée courte |

Les autorisations sont **toujours vérifiées côté serveur**, par des guards NestJS fondés sur les permissions. Côté frontend, les droits ne servent qu'à l'affichage.

### 3.2 Structure universitaire (100 % dynamique)

| Table | Colonnes clés | Contraintes / index |
|---|---|---|
| `faculties` | kind (`FACULTE`, `ECOLE`, `INSTITUT`), name, short_name, slug, sort_order, is_active | slug unique |
| `programs` (filières) | faculty_id, name, code, slug, is_active | unique (faculty_id, slug) |
| `academic_levels` | code (ex. L1, M2), label, cycle, sort_order, is_active | code unique |
| `semesters` | level_id, code (ex. S1), label, sort_order, is_active | unique (level_id, code) |
| `subjects` (matières, catalogue) | name, code, slug, is_active | slug unique, index trigram sur le nom |

- `is_active = false` correspond à « désactivé » : l'élément est masqué des menus publics mais conservé.
- `archived_at` correspond à « archivé ».
- La suppression physique n'est autorisée qu'**en l'absence de dépendances**. Un appel `GET /…/:id/deletion-impact` renvoie les éléments touchés (nombre de matières, de documents, de corrigés), affichés avant toute confirmation. Dès qu'il existe des documents, l'interface propose l'archivage.

| `subject_offerings` | subject_id, program_id, semester_id, is_active | unique (matière, filière, semestre) |

**Tronc commun** : `subjects` est un catalogue ; une matière est rattachée à une ou plusieurs filières, pour un semestre donné, par `subject_offerings`. Un document référence sa **matière** et son **semestre de passage** ; ses filières (et donc sa faculté) s'en déduisent. Un sujet de tronc commun apparaît ainsi dans chaque filière concernée sans être dupliqué.

### 3.3 Documents et corrigés

| Table | Colonnes clés | Contraintes / index |
|---|---|---|
| `documents` | title, description, subject_id, semester_id (qui déterminent filières, niveau et faculté), academic_year (`2024-2025`), exam_year, eval_type (`DEVOIR_SURVEILLE`, `EXAMEN_FINAL`, `RATTRAPAGE`, `TP`, `TD`, `CONCOURS`, `AUTRE`), teacher_name, duration_minutes, author_id, status (`DRAFT`, `PENDING`, `PUBLISHED`, `ARCHIVED`), current_version_id, published_at, download_count, search_vector (`tsvector`, généré) | GIN (search_vector), GIN trigram (title), btree (subject_id, status, exam_year), CHECK sur le format de academic_year |
| `files` | storage_key, preview_key, original_filename, mime_type (PDF, DOCX, JPG, PNG uniquement), size_bytes, sha256, page_count, scan_status (`PENDING`, `CLEAN`, `INFECTED`, `ERROR`), processing_status, ocr_applied, extracted_text, uploaded_by | index (sha256) pour les doublons exacts |
| `document_versions` | document_id, version_no, file_id, change_note, created_by | unique (document_id, version_no) |
| `corrections` | document_id, category (`OFFICIELLE`, `VALIDEE_ENSEIGNANT`, `COMMUNAUTAIRE`, `IA`), title, content_md (Markdown + LaTeX), file_version_key (optionnel), author_id, validated_by, status, ai_model | index (document_id, status) ; CHECK : `category = 'IA'` impose `ai_model NOT NULL` |
| `correction_revisions` | correction_id, revision_no, content_md, edited_by, note | historique complet |

Garde-fou sur les corrigés IA : une correction de catégorie `IA` **ne peut pas changer de catégorie**. Un trigger SQL l'interdit, et l'interface affiche un badge distinct. Si un enseignant valide une proposition de l'IA, on crée une **nouvelle** correction `VALIDEE_ENSEIGNANT` qui référence la source ; l'origine reste traçable.

**Doublons** :
- exacts : même SHA-256 ;
- probables : similarité trigram du titre combinée à la similarité du texte extrait, sur la même matière et la même année.

Les doublons sont signalés au modérateur, jamais bloqués silencieusement.

### 3.4 Contributions, signalements, activité

| Table | Colonnes clés | Contraintes |
|---|---|---|
| `submissions` | kind (`DOCUMENT`, `CORRECTION`), document_id, correction_id, submitted_by, status (`DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `REJECTED`, `ARCHIVED`), reviewer_id, review_note, duplicate_candidates (jsonb) | CHECK : exactement une cible selon kind ; transitions validées par une machine à états côté serveur |
| `submission_events` | submission_id, from_status, to_status, actor_id, note | historique du workflow |
| `reports` | target_type, target_id, reason (`ERREUR_METADONNEES`, `MAUVAIS_FICHIER`, `CORRIGE_FAUX`, `DOUBLON`, `CONTENU_INAPPROPRIE`, `AUTRE`), message, reporter_id (optionnel), status, handled_by | |
| `favorites` | user_id, document_id | PK composite |
| `document_views` | user_id, document_id, viewed_at | historique de consultation (comptes connectés uniquement) |
| `downloads` | document_version_id, user_id (optionnel), ip_hash, created_at | statistiques (IP hachée, jamais en clair) |
| `notifications` | user_id, type, payload (jsonb), read_at | index (user_id, read_at) |
| `audit_logs` | actor_id, action, target_type, target_id, before (jsonb), after (jsonb), ip_hash, created_at | **ajout seul** : le rôle SQL de l'application n'a ni `UPDATE` ni `DELETE` sur cette table |

### 3.5 Intelligence artificielle

| Table | Colonnes clés | Contraintes / index |
|---|---|---|
| `document_chunks` | document_id, document_version_id **ou** correction_id, chunk_no, page_from, page_to, content, token_count, embedding `vector(1024)`, embedding_model | HNSW (embedding, cosinus) ; index (document_id) |
| `ai_conversations` | user_id (optionnel), document_id (optionnel), title | |
| `ai_messages` | conversation_id, role, content, citations (jsonb : chunk, document, page), model, tokens_in, tokens_out | |
| `ai_settings` | provider, chat_model, embedding_model, temperature, max_tokens, quotas par rôle, enabled | **aucune clé API en base** : les clés restent dans les variables d'environnement du serveur |

La dimension est fixée à 1024 (voir « Écarts »). Changer de modèle déclenche une tâche de **réindexation** ; la colonne `embedding_model` permet de la faire progressivement.

**Cloisonnement du RAG** : la vue `public_document_chunks` ne contient que les passages de documents publiés et non archivés, de leur version courante, et des corrigés publiés hors IA. C'est la seule source autorisée pour l'assistant public : un document non publié ne peut pas atteindre le modèle, quelle que soit la question posée. Mesure faite sur 10 000 passages : la recherche passe par l'index HNSW (candidats) puis par cette vue (filtre), en 11 ms.

---

## 4. Modules fonctionnels

| Module | Contenu |
|---|---|
| **Portail public** | Accueil (recherche, structure par faculté), exploration faculté → filière → niveau → semestre → matière, fiche document (visionneuse, téléchargement, corrigés par catégorie, documents similaires, assistant). Consultation **sans compte**. |
| **Recherche** | Filtres combinables (filière, niveau, semestre, matière, année, type, enseignant), mots-clés, contenu des PDF (plein texte), mode sémantique, tri, pagination, filtres dans l'URL (partageables). |
| **Compte** | Inscription avec vérification de l'email, connexion, déconnexion (dont « tous les appareils »), mot de passe oublié, profil, favoris, historique de consultation, contributions et leur statut, notifications. |
| **Contribution** | Dépôt d'un sujet ou d'un corrigé, avec métadonnées guidées par les listes dynamiques, brouillon, suivi du statut, réponse aux demandes de correction. |
| **Modération** | File de contributions, vérification (fichier, structure, année, type, doublons détectés), validation, refus motivé, demande de correction. Mêmes étapes pour les corrigés. Notification à chaque transition. |
| **Administration** | Statistiques (les dix indicateurs demandés), CRUD de la structure universitaire avec analyse d'impact, gestion des documents (métadonnées, versions, archivage, **import en masse** via ZIP + manifeste CSV avec rapport d'erreurs ligne par ligne), corrigés, signalements, utilisateurs, rôles et vérification des enseignants, paramétrage de l'IA, journal d'audit filtrable, état des sauvegardes. |
| **Ingestion** | Contrôle du type réel (octets magiques, pas l'extension), taille maximale, antivirus, conversion DOCX → PDF, extraction de texte, OCR si nécessaire, découpage par page, embeddings, détection des doublons. Chaque étape est reprenable et son statut visible par l'administration. |
| **Assistant IA** | Conversation sur un document : explication d'exercice, méthode, démonstration, chapitres concernés, exercices similaires. Réponses avec **références** (document, page). Indique clairement quand l'information n'est pas dans la bibliothèque. Génération de corrigé structurée en 7 étapes, enregistrée comme `IA` et soumise à modération avant toute publication. Quotas par utilisateur. |
| **Lecture intelligente** | Mots-clés extraits, suggestion de classement (matière, type) proposée au modérateur sans jamais être appliquée automatiquement, repérage des exercices. Le repérage des formules se limite à ce que l'OCR permet : Tesseract lit mal les formules complexes ; c'est une limite connue. |

---

## 5. Dépendances

### Services
PostgreSQL 17 (+ pgvector, unaccent, pg_trgm, citext), Redis 7, MinIO, ClamAV, Nginx, un serveur SMTP pour les emails transactionnels.

### apps/api (principales)
`@nestjs/{core,common,platform-express,config,swagger,throttler,schedule}` 12.x, `drizzle-orm` 0.45.4 + `pg` 8.23 (et `drizzle-kit` 0.31.11 en développement), `zod`, `argon2`, `bullmq`, `@aws-sdk/client-s3`, `file-type` (détection par octets magiques), `pdfjs-dist` (extraction côté worker), `nodemailer`, `pino` / `nestjs-pino` (journaux structurés), `helmet`, `ioredis`, `@nestjs/terminus` (sondes de santé), `@anthropic-ai/sdk` et/ou `openai` (selon le fournisseur retenu).

### Outils système (image worker)
`tesseract-ocr-fra`, `tesseract-ocr-eng`, `poppler-utils`, `libreoffice-writer-nogui`.

### apps/web (principales)
`next` 16, `react` 19, `tailwindcss` 4, shadcn/ui (Radix), `@tanstack/react-query`, `react-hook-form` + `zod`, `pdfjs-dist` (pdf.js), `react-markdown`, `remark-math`, `rehype-katex`, `rehype-sanitize`, `katex`, `lucide-react`.

### Tests
Vitest (API, outil par défaut de NestJS 12), Supertest, Vitest et Testing Library (web), Playwright (end-to-end bureau et mobile), k6 ou autocannon (performances).

Les versions exactes seront figées dans les fichiers `package-lock.json` et vérifiées à l'installation.

---

## 6. Plan de développement

| Phase | Livrable | Critère de validation |
|---|---|---|
| 1 | Ce dossier | Votre validation |
| 2 | Schéma Drizzle, migrations SQL (extensions, index, contraintes, triggers), données de démo | Migrations appliquées sur une base vide ; tests des contraintes (suppression bloquée, catégorie IA immuable, journal en ajout seul) |
| 3 | Socle API : configuration, erreurs, journaux, Swagger, santé, sécurité HTTP, limitation des requêtes | API qui démarre, `/api/docs` accessible, tests verts |
| 4 | Socle web : design system (bleu profond et blanc), layouts public et admin, client API généré | Rendu vérifié en bureau et en mobile (captures Playwright) |
| 5 | Socle d'authentification (connexion, sessions, permissions, premier administrateur) ; CRUD de la structure universitaire (API + admin), menus publics dynamiques | Créer, modifier, désactiver, réactiver, archiver et supprimer une filière ; analyse d'impact ; le menu public se met à jour |
| 6 | Bibliothèque : dépôt, pipeline d'ingestion, versions, visionneuse, téléchargement, doublons, signalements, import en masse, recherche plein texte | Un PDF scanné déposé devient trouvable par son contenu |
| 7 | Corrigés (4 catégories, historique, formules) et workflow de modération complet | Parcours étudiant → modérateur → publication, de bout en bout |
| 8 | Inscription et vérification de l’adresse, récupération de mot de passe, gestion des utilisateurs et des rôles, enseignants vérifiés, profil, favoris, historiques, notifications, statistiques, journal consultable | Tests de permissions : chaque route protégée refuse un rôle non autorisé |
| 9 | IA : fournisseurs, embeddings, recherche sémantique, RAG avec citations, assistant, génération de corrigés, paramétrage admin | Tests avec le fournisseur factice ; puis test réel sur votre serveur avec votre clé |
| 10 | Durcissement : revue OWASP, tests e2e mobile, performances | Rapport de tests réellement exécutés |
| 11 | Docker, Nginx et HTTPS, CI/CD GitHub Actions, sauvegarde et restauration testées, documentation | Restauration réussie d'une sauvegarde sur une base vierge |

Chaque phase se termine par un compte rendu : fonctionnalités, fichiers, tests réellement exécutés, problèmes connus. Le code est poussé sur une branche, avec une pull request par phase.

### Hypothèse de dimensionnement (production)
Un serveur Linux de **4 vCPU, 8 Go de RAM et 100 Go de disque** au départ. ClamAV consomme à lui seul environ 1,5 Go de RAM, et l'OCR est gourmand en CPU. L'architecture permet ensuite de séparer la base de données, d'ajouter des workers, ou de déplacer MinIO.

### Risques identifiés
1. **Droits de diffusion** : publier les sujets et corrigés des enseignants demande l'accord de l'université. À confirmer côté administration avant la mise en ligne publique.
2. **Qualité de l'OCR** sur des scans anciens ou des formules manuscrites : la recherche fonctionnera sur ces documents, mais moins bien.
3. **Coût de l'IA** : quotas par utilisateur et par jour, mise en cache des embeddings, plafond de dépenses à fixer.
4. **Corrigés générés par IA** potentiellement faux en mathématiques : badge permanent, modération obligatoire, aucune présentation comme officiel.
5. **Écart de versions** : environnement de test ici en PostgreSQL 16 + pgvector 0.6, production en PostgreSQL 17 + pgvector 0.8. Seules des fonctionnalités communes aux deux seront utilisées, et la CI testera la cible de production.

---

## 7. Décisions

| Sujet | Décision (19/11/2026) |
|---|---|
| Dépôt | `hacker-telecom/labth-que` |
| Fournisseur d'IA | Non choisi : abstraction multi-fournisseurs, embeddings en 1024 dimensions. À fixer avant la phase 9. |
| Tronc commun | Pris en charge (`subject_offerings`). |
| Serveur / SMTP | Hypothèse 4 vCPU / 8 Go conservée ; SMTP configurable, emails écrits dans les journaux en développement. |
