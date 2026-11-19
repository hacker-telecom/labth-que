import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamps } from './_common.js';
import { corrections, documents } from './documents.js';
import { submissionKind, submissionStatus } from './enums.js';
import { users } from './users.js';

export interface DuplicateCandidate {
  documentId: string;
  reason: 'SAME_FILE' | 'SIMILAR_TITLE' | 'SIMILAR_CONTENT';
  score: number;
}

/**
 * Contribution soumise à modération. Les transitions de statut autorisées
 * sont vérifiées par le trigger `submissions_transition_guard` (migration
 * 0002), en plus du service applicatif.
 */
export const submissions = pgTable(
  'submissions',
  {
    id: id(),
    kind: submissionKind('kind').notNull(),
    documentId: uuid('document_id').references(() => documents.id, {
      onDelete: 'cascade',
    }),
    correctionId: uuid('correction_id').references(() => corrections.id, {
      onDelete: 'cascade',
    }),
    submittedBy: uuid('submitted_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: submissionStatus('status').notNull().default('DRAFT'),
    reviewerId: uuid('reviewer_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewNote: text('review_note'),
    duplicateCandidates: jsonb('duplicate_candidates')
      .$type<DuplicateCandidate[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    check(
      'submissions_target_matches_kind',
      sql`(${t.kind} = 'DOCUMENT' AND ${t.documentId} IS NOT NULL AND ${t.correctionId} IS NULL)
       OR (${t.kind} = 'CORRECTION' AND ${t.correctionId} IS NOT NULL AND ${t.documentId} IS NULL)`,
    ),
    check(
      'submissions_decision_has_note',
      sql`${t.status} NOT IN ('REJECTED', 'CHANGES_REQUESTED') OR length(trim(coalesce(${t.reviewNote}, ''))) > 0`,
    ),
    // Une seule contribution ouverte par cible.
    uniqueIndex('submissions_open_document_unique')
      .on(t.documentId)
      .where(sql`${t.status} NOT IN ('APPROVED', 'REJECTED', 'ARCHIVED')`),
    uniqueIndex('submissions_open_correction_unique')
      .on(t.correctionId)
      .where(sql`${t.status} NOT IN ('APPROVED', 'REJECTED', 'ARCHIVED')`),
    index('submissions_queue_idx').on(t.status, t.submittedAt),
    index('submissions_submitter_idx').on(t.submittedBy),
  ],
);

export const submissionEvents = pgTable(
  'submission_events',
  {
    id: id(),
    submissionId: uuid('submission_id')
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    fromStatus: submissionStatus('from_status'),
    toStatus: submissionStatus('to_status').notNull(),
    actorId: uuid('actor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('submission_events_submission_idx').on(t.submissionId)],
);
