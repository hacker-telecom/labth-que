import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: Database;
  pool: pg.Pool;
}

/** Connexion applicative (rôle aube_app). */
export function createDatabase(
  connectionString: string,
  options: { max?: number } = {},
): DatabaseHandle {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    // Une requête bloquée ne doit pas immobiliser une connexion indéfiniment.
    statement_timeout: 30_000,
    idle_in_transaction_session_timeout: 60_000,
  });
  return { db: drizzle(pool, { schema }), pool };
}
