/**
 * Prépare la base des tests de bout en bout du portail, avec les mêmes
 * commandes qu'une installation réelle : script d'initialisation PostgreSQL,
 * migrations, rôles et permissions, création de l'administrateur.
 * Lancé par e2e/global-setup.ts (via tsx).
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';
import pg from 'pg';
import { createDatabase } from '../../../api/src/database/client.js';
import { runMigrations } from '../../../api/src/database/migrate.js';
import { seedSystem } from '../../../api/src/database/seeds/system.js';
import { hashPassword } from '../../../api/src/modules/auth/password.js';
import { createAdmin } from '../../../api/src/scripts/create-admin.js';
import { ACCOUNTS, E2E } from './accounts.ts';

const initScript = fileURLToPath(new URL('../../../../infra/postgres/init/01-roles-and-extensions.sh', import.meta.url));

const admin = new pg.Client({ connectionString: E2E.pgAdminUrl });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${E2E.dbName} WITH (FORCE)`);
await admin.end();

const adminUrl = new URL(E2E.pgAdminUrl);
execFileSync('bash', [initScript], {
  stdio: 'pipe',
  env: {
    ...process.env,
    PGHOST: adminUrl.hostname,
    PGPORT: adminUrl.port || '5432',
    PGPASSWORD: decodeURIComponent(adminUrl.password),
    POSTGRES_USER: decodeURIComponent(adminUrl.username),
    AUBE_DB_NAME: E2E.dbName,
    AUBE_OWNER_PASSWORD: E2E.ownerPassword,
    AUBE_APP_PASSWORD: E2E.appPassword,
  },
});

await runMigrations(E2E.ownerUrl);
const { db, pool } = createDatabase(E2E.appUrl, { max: 2 });
try {
  await seedSystem(db);
  await createAdmin(db, ACCOUNTS.admin);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, status)
     VALUES ($1, $2, $3, $4, 'ACTIVE') RETURNING id`,
    [ACCOUNTS.student.email, await hashPassword(ACCOUNTS.student.password), ACCOUNTS.student.firstName, ACCOUNTS.student.lastName],
  );
  await pool.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'STUDENT'`, [rows[0].id]);
} finally {
  await pool.end();
}

const redis = new Redis(E2E.redisUrl);
await redis.flushdb();
await redis.quit();
console.log(`Base ${E2E.dbName} prête.`);
