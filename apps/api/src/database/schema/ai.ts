import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  pgView,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';
import { EMBEDDING_DIMENSIONS, createdAt, id, timestamps } from './_common.js';
import { corrections, documentVersions, documents } from './documents.js';
import { aiMessageRole } from './enums.js';
import { users } from './users.js';

/**
 * Passages indexés pour la recherche sémantique et le RAG.
 * Source : une version de document OU un corrigé (jamais les deux).
 * `document_id` est toujours renseigné, pour que le filtre de publication
 * s'applique dans la requête SQL elle-même.
 */
export const documentChunks = pgTable(
  'document_chunks',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    documentVersionId: uuid('document_version_id').references(
      () => documentVersions.id,
      { onDelete: 'cascade' },
    ),
    correctionId: uuid('correction_id').references(() => corrections.id, {
      onDelete: 'cascade',
    }),
    chunkNo: integer('chunk_no').notNull(),
    pageFrom: integer('page_from'),
    pageTo: integer('page_to'),
    content: text('content').notNull(),
    tokenCount: integer('token_count'),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingModel: varchar('embedding_model', { length: 100 }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'document_chunks_one_source',
      sql`(${t.documentVersionId} IS NULL) <> (${t.correctionId} IS NULL)`,
    ),
    check(
      'document_chunks_pages',
      sql`${t.pageFrom} IS NULL OR (${t.pageFrom} >= 1 AND ${t.pageTo} >= ${t.pageFrom})`,
    ),
    check(
      'document_chunks_embedding_model',
      sql`${t.embedding} IS NULL OR ${t.embeddingModel} IS NOT NULL`,
    ),
    uniqueIndex('document_chunks_version_no_unique')
      .on(t.documentVersionId, t.chunkNo)
      .where(sql`${t.documentVersionId} IS NOT NULL`),
    uniqueIndex('document_chunks_correction_no_unique')
      .on(t.correctionId, t.chunkNo)
      .where(sql`${t.correctionId} IS NOT NULL`),
    index('document_chunks_document_idx').on(t.documentId),
    index('document_chunks_embedding_hnsw_idx').using(
      'hnsw',
      t.embedding.op('vector_cosine_ops'),
    ),
  ],
);

/**
 * Vue créée par la migration 0002 (`.existing()` : drizzle-kit ne la gère
 * pas). C'est la SEULE source que l'assistant public a le droit
 * d'interroger : elle ne contient que des passages de documents publiés.
 */
export const publicDocumentChunks = pgView('public_document_chunks', {
  id: uuid('id').notNull(),
  documentId: uuid('document_id').notNull(),
  documentVersionId: uuid('document_version_id'),
  correctionId: uuid('correction_id'),
  chunkNo: integer('chunk_no').notNull(),
  pageFrom: integer('page_from'),
  pageTo: integer('page_to'),
  content: text('content').notNull(),
  embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
  embeddingModel: varchar('embedding_model', { length: 100 }),
}).existing();

export interface AiCitation {
  chunkId: string;
  documentId: string;
  correctionId?: string;
  pageFrom?: number | null;
  pageTo?: number | null;
}

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id').references(() => documents.id, {
      onDelete: 'set null',
    }),
    title: varchar('title', { length: 200 }),
    ...timestamps(),
  },
  (t) => [index('ai_conversations_user_idx').on(t.userId, t.updatedAt)],
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: id(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: aiMessageRole('role').notNull(),
    content: text('content').notNull(),
    citations: jsonb('citations')
      .$type<AiCitation[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    provider: varchar('provider', { length: 50 }),
    model: varchar('model', { length: 100 }),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    latencyMs: integer('latency_ms'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [
    index('ai_messages_conversation_idx').on(t.conversationId, t.createdAt),
  ],
);

/**
 * Paramètres de l'IA modifiables depuis l'administration (une seule ligne).
 * Les clés d'API n'y figurent jamais : elles restent dans l'environnement
 * du serveur.
 */
export const aiSettings = pgTable(
  'ai_settings',
  {
    id: smallint('id').primaryKey().default(1),
    provider: varchar('provider', { length: 50 }).notNull().default('none'),
    chatModel: varchar('chat_model', { length: 100 }),
    embeddingProvider: varchar('embedding_provider', { length: 50 })
      .notNull()
      .default('none'),
    embeddingModel: varchar('embedding_model', { length: 100 }),
    temperature: numeric('temperature', { precision: 3, scale: 2 })
      .notNull()
      .default('0.20'),
    maxOutputTokens: integer('max_output_tokens').notNull().default(2000),
    dailyQuotaStudent: integer('daily_quota_student').notNull().default(30),
    dailyQuotaTeacher: integer('daily_quota_teacher').notNull().default(100),
    assistantEnabled: boolean('assistant_enabled').notNull().default(false),
    generationEnabled: boolean('generation_enabled').notNull().default(false),
    updatedBy: uuid('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check('ai_settings_singleton', sql`${t.id} = 1`),
    check(
      'ai_settings_temperature_range',
      sql`${t.temperature} >= 0 AND ${t.temperature} <= 2`,
    ),
    check(
      'ai_settings_limits_positive',
      sql`${t.maxOutputTokens} > 0 AND ${t.dailyQuotaStudent} >= 0 AND ${t.dailyQuotaTeacher} >= 0`,
    ),
  ],
);
