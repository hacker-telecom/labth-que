import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildOpenApiDocument, createApp } from '../app.factory.js';

/**
 * Écrit le document OpenAPI dans apps/api/openapi.json, sans démarrer de
 * serveur ni interroger la base. Ce fichier est versionné : le client web en
 * génère ses types (tools/openapi-types), et la CI vérifie qu'il est à jour.
 *
 * Usage : npm run openapi:export -w @aube/api (après `nest build`).
 */
const OUTPUT = fileURLToPath(new URL('../../openapi.json', import.meta.url));

// Valeurs factices : aucune connexion n'est ouverte pour produire le document.
process.env.DATABASE_URL ??= 'postgres://aube_app:unused@127.0.0.1:1/unused';
process.env.REDIS_URL ??= 'redis://127.0.0.1:1';
process.env.LOG_LEVEL = 'silent';
process.env.NODE_ENV ??= 'development';

const app = await createApp();
try {
  const document = buildOpenApiDocument(app);
  writeFileSync(OUTPUT, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`Document OpenAPI écrit dans ${OUTPUT}`);
} finally {
  await app.close();
}
