import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

export const MIGRATIONS_FOLDER = fileURLToPath(
  new URL('./migrations', import.meta.url),
);

/**
 * Applique les migrations en attente, dans une transaction unique.
 * Doit être exécuté avec le rôle PROPRIÉTAIRE du schéma (aube_owner),
 * jamais avec le rôle applicatif.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) {
    console.error('DATABASE_MIGRATION_URL est requis (rôle propriétaire du schéma).');
    process.exit(1);
  }
  try {
    await runMigrations(url);
    console.log('Migrations appliquées.');
  } catch (error) {
    console.error('Échec des migrations :', error);
    process.exit(1);
  }
}
