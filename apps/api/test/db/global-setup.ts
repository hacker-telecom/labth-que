import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/database/migrate.js';

/**
 * Prépare une base de test VIERGE à chaque exécution :
 *  1. supprime la base de test ;
 *  2. exécute le script d'initialisation de production
 *     (infra/postgres/init/01-roles-and-extensions.sh) ;
 *  3. applique toutes les migrations avec le rôle propriétaire.
 *
 * Variables (valeurs par défaut adaptées au développement local) :
 *   TEST_PG_HOST, TEST_PG_PORT, TEST_PG_ADMIN_USER, TEST_PG_ADMIN_PASSWORD,
 *   AUBE_OWNER_PASSWORD, AUBE_APP_PASSWORD.
 */
const host = process.env.TEST_PG_HOST ?? 'localhost';
const port = process.env.TEST_PG_PORT ?? '5432';
const adminUser = process.env.TEST_PG_ADMIN_USER ?? 'postgres';
const adminPassword = process.env.TEST_PG_ADMIN_PASSWORD ?? 'postgres';
const ownerPassword = process.env.AUBE_OWNER_PASSWORD ?? 'dev_owner_pw';
const appPassword = process.env.AUBE_APP_PASSWORD ?? 'dev_app_pw';
const dbName = 'aube_test';

const INIT_SCRIPT = fileURLToPath(
  new URL('../../../../infra/postgres/init/01-roles-and-extensions.sh', import.meta.url),
);

const url = (user: string, password: string, db: string) =>
  `postgres://${user}:${encodeURIComponent(password)}@${host}:${port}/${db}`;

export interface TestDatabaseUrls {
  admin: string;
  owner: string;
  app: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    db: TestDatabaseUrls;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  const admin = new pg.Client({
    connectionString: url(adminUser, adminPassword, 'postgres'),
  });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  } finally {
    await admin.end();
  }

  execFileSync('bash', [INIT_SCRIPT], {
    stdio: 'pipe',
    env: {
      ...process.env,
      PGHOST: host,
      PGPORT: port,
      PGPASSWORD: adminPassword,
      POSTGRES_USER: adminUser,
      AUBE_DB_NAME: dbName,
      AUBE_OWNER_PASSWORD: ownerPassword,
      AUBE_APP_PASSWORD: appPassword,
    },
  });

  const urls: TestDatabaseUrls = {
    admin: url(adminUser, adminPassword, dbName),
    owner: url('aube_owner', ownerPassword, dbName),
    app: url('aube_app', appPassword, dbName),
  };
  await runMigrations(urls.owner);
  project.provide('db', urls);
}
