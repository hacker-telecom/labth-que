import { sql } from 'drizzle-orm';
import { customType, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Clé primaire UUID v7 générée par PostgreSQL (fonction `uuid_generate_v7()`
 * créée par la migration 0000). Les UUID v7 sont ordonnés dans le temps, ce
 * qui garde les index B-tree compacts, et restent non devinables.
 */
export const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuid_generate_v7()`);

export const createdAt = () =>
  timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow();

/** Mis à jour par le trigger `set_updated_at` (migration 0002), pas par l'application. */
export const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow();

export const archivedAt = () =>
  timestamp('archived_at', { withTimezone: true, mode: 'date' });

export const timestamps = () => ({
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Colonne `tsvector`, alimentée par trigger. Jamais écrite par l'application. */
export const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

/** Texte insensible à la casse (extension citext). */
export const citext = customType<{ data: string }>({
  dataType() {
    return 'citext';
  },
});

/**
 * Dimension des embeddings. Fixée à 1024 : proposée par OpenAI
 * text-embedding-3 (paramètre `dimensions`), Mistral `mistral-embed`,
 * et les modèles auto-hébergeables bge-m3 et multilingual-e5-large.
 * Changer cette valeur impose une migration et une réindexation complète.
 */
export const EMBEDDING_DIMENSIONS = 1024;
