import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamps } from './_common.js';
import { corrections, documents, files } from './documents.js';
import { reportReason, reportStatus, reportTarget } from './enums.js';
import { users } from './users.js';

export const reports = pgTable(
  'reports',
  {
    id: id(),
    targetType: reportTarget('target_type').notNull(),
    documentId: uuid('document_id').references(() => documents.id, {
      onDelete: 'cascade',
    }),
    correctionId: uuid('correction_id').references(() => corrections.id, {
      onDelete: 'cascade',
    }),
    reason: reportReason('reason').notNull(),
    message: text('message'),
    /** Null si le signalement est anonyme. */
    reporterId: uuid('reporter_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /** Empreinte de l'IP pour limiter les abus, jamais l'IP en clair. */
    reporterIpHash: varchar('reporter_ip_hash', { length: 64 }),
    status: reportStatus('status').notNull().default('OPEN'),
    handledBy: uuid('handled_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    resolutionNote: text('resolution_note'),
    ...timestamps(),
  },
  (t) => [
    check(
      'reports_target_matches_type',
      sql`(${t.targetType} = 'DOCUMENT' AND ${t.documentId} IS NOT NULL AND ${t.correctionId} IS NULL)
       OR (${t.targetType} = 'CORRECTION' AND ${t.correctionId} IS NOT NULL AND ${t.documentId} IS NULL)`,
    ),
    check(
      'reports_message_length',
      sql`${t.message} IS NULL OR length(${t.message}) <= 2000`,
    ),
    index('reports_queue_idx').on(t.status, t.createdAt),
    index('reports_document_idx').on(t.documentId),
  ],
);

export const favorites = pgTable(
  'favorites',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.documentId] }),
    index('favorites_document_idx').on(t.documentId),
  ],
);

/** Historique de consultation (une ligne par utilisateur et document). */
export const documentViews = pgTable(
  'document_views',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    firstViewedAt: createdAt(),
    lastViewedAt: timestamp('last_viewed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    viewCount: integer('view_count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.documentId] }),
    index('document_views_recent_idx').on(t.userId, t.lastViewedAt),
  ],
);

export const downloads = pgTable(
  'downloads',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    fileId: uuid('file_id')
      .notNull()
      .references(() => files.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ipHash: varchar('ip_hash', { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [
    index('downloads_document_idx').on(t.documentId),
    index('downloads_created_idx').on(t.createdAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 60 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body'),
    /** Chemin relatif dans l'application (jamais une URL externe). */
    link: varchar('link', { length: 500 }),
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'notifications_link_relative',
      sql`${t.link} IS NULL OR ${t.link} ~ '^/[^/]'`,
    ),
    index('notifications_user_unread_idx')
      .on(t.userId, t.createdAt)
      .where(sql`${t.readAt} IS NULL`),
    index('notifications_user_idx').on(t.userId, t.createdAt),
  ],
);
