import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { archivedAt, createdAt, id, timestamps, tsvector } from './_common.js';
import { semesters, subjects } from './academic.js';
import {
  correctionCategory,
  evalType,
  processingStatus,
  publicationStatus,
  scanStatus,
} from './enums.js';
import { users } from './users.js';

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
] as const;

/**
 * Fichier stocké (S3/MinIO) et état de son traitement. Partagé par les
 * versions de documents et les pièces jointes de corrigés, pour qu'un seul
 * pipeline d'ingestion (antivirus, extraction, OCR) s'applique à tout.
 */
export const files = pgTable(
  'files',
  {
    id: id(),
    storageKey: text('storage_key').notNull().unique(),
    /** PDF de prévisualisation (DOCX converti) ; null si l'original est affichable. */
    previewKey: text('preview_key'),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    pageCount: integer('page_count'),
    scanStatus: scanStatus('scan_status').notNull().default('PENDING'),
    scannedAt: timestamp('scanned_at', { withTimezone: true }),
    /** Nom de la menace détectée par l'antivirus, le cas échéant. */
    scanSignature: varchar('scan_signature', { length: 200 }),
    processingStatus: processingStatus('processing_status')
      .notNull()
      .default('PENDING'),
    processingError: text('processing_error'),
    ocrApplied: boolean('ocr_applied').notNull().default(false),
    extractedText: text('extracted_text'),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [
    check(
      'files_mime_allowed',
      sql`${t.mimeType} IN (${sql.raw(ALLOWED_MIME_TYPES.map((m) => `'${m}'`).join(', '))})`,
    ),
    check('files_size_positive', sql`${t.sizeBytes} > 0`),
    check('files_sha256_format', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check(
      'files_infected_has_signature',
      sql`${t.scanStatus} <> 'INFECTED' OR ${t.scanSignature} IS NOT NULL`,
    ),
    index('files_sha256_idx').on(t.sha256),
    index('files_pipeline_idx').on(t.scanStatus, t.processingStatus),
  ],
);

/** Sujet (devoir, examen, TP, TD…). */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    title: varchar('title', { length: 300 }).notNull(),
    description: text('description'),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    /** Semestre de passage ; avec la matière, il détermine filière(s), niveau et faculté via `subject_offerings`. */
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'restrict' }),
    /** Année académique, au format « 2024-2025 ». */
    academicYear: varchar('academic_year', { length: 9 }).notNull(),
    /** Année civile de passage de l'épreuve. */
    examYear: smallint('exam_year'),
    evalType: evalType('eval_type').notNull(),
    teacherName: varchar('teacher_name', { length: 200 }),
    durationMinutes: smallint('duration_minutes'),
    keywords: text('keywords')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: publicationStatus('status').notNull().default('DRAFT'),
    currentVersionId: uuid('current_version_id').references(
      (): AnyPgColumn => documentVersions.id,
      { onDelete: 'restrict' },
    ),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    publishedBy: uuid('published_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    archivedAt: archivedAt(),
    archiveReason: text('archive_reason'),
    downloadCount: integer('download_count').notNull().default(0),
    viewCount: integer('view_count').notNull().default(0),
    /** Calculé par le trigger `documents_search_vector` : titre, matière, filières, enseignant, description, texte extrait. */
    searchVector: tsvector('search_vector'),
    ...timestamps(),
  },
  (t) => [
    check(
      'documents_academic_year_format',
      sql`CASE WHEN ${t.academicYear} ~ '^[0-9]{4}-[0-9]{4}$'
        THEN split_part(${t.academicYear}, '-', 2)::int = split_part(${t.academicYear}, '-', 1)::int + 1
        ELSE false END`,
    ),
    check(
      'documents_exam_year_range',
      sql`${t.examYear} IS NULL OR ${t.examYear} BETWEEN 1950 AND 2100`,
    ),
    check(
      'documents_duration_range',
      sql`${t.durationMinutes} IS NULL OR ${t.durationMinutes} BETWEEN 1 AND 1440`,
    ),
    check(
      'documents_published_complete',
      sql`${t.status} <> 'PUBLISHED' OR (${t.currentVersionId} IS NOT NULL AND ${t.publishedAt} IS NOT NULL)`,
    ),
    check(
      'documents_archived_consistent',
      sql`(${t.status} = 'ARCHIVED') = (${t.archivedAt} IS NOT NULL)`,
    ),
    check('documents_counters_positive', sql`${t.downloadCount} >= 0 AND ${t.viewCount} >= 0`),
    index('documents_search_idx').using('gin', t.searchVector),
    index('documents_title_trgm_idx').using('gin', t.title.op('gin_trgm_ops')),
    index('documents_teacher_trgm_idx').using(
      'gin',
      t.teacherName.op('gin_trgm_ops'),
    ),
    index('documents_subject_semester_idx').on(t.subjectId, t.semesterId),
    index('documents_status_published_idx').on(t.status, t.publishedAt),
    index('documents_exam_year_idx').on(t.examYear),
    index('documents_eval_type_idx').on(t.evalType),
    index('documents_author_idx').on(t.authorId),
  ],
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references((): AnyPgColumn => documents.id, { onDelete: 'cascade' }),
    versionNo: integer('version_no').notNull(),
    fileId: uuid('file_id')
      .notNull()
      .unique()
      .references(() => files.id, { onDelete: 'restrict' }),
    changeNote: text('change_note'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('document_versions_doc_no_unique').on(t.documentId, t.versionNo),
    check('document_versions_no_positive', sql`${t.versionNo} >= 1`),
  ],
);

/**
 * Corrigés. Garde-fous en base (migration 0002) :
 *  - un corrigé IA ne peut jamais changer de catégorie, et aucun corrigé ne
 *    peut le devenir après coup (trigger `corrections_category_guard`) ;
 *  - un corrigé IA porte toujours le modèle qui l'a produit.
 */
export const corrections = pgTable(
  'corrections',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'restrict' }),
    category: correctionCategory('category').notNull(),
    title: varchar('title', { length: 300 }).notNull(),
    /** Contenu Markdown avec formules LaTeX ($…$, $$…$$). */
    contentMd: text('content_md'),
    attachmentFileId: uuid('attachment_file_id')
      .unique()
      .references(() => files.id, { onDelete: 'restrict' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: publicationStatus('status').notNull().default('DRAFT'),
    validatedBy: uuid('validated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    validatedAt: timestamp('validated_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    aiProvider: varchar('ai_provider', { length: 50 }),
    aiModel: varchar('ai_model', { length: 100 }),
    /** Corrigé dont celui-ci est issu (ex. validation enseignante d'une proposition IA). */
    derivedFromId: uuid('derived_from_id').references(
      (): AnyPgColumn => corrections.id,
      { onDelete: 'set null' },
    ),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [
    check(
      'corrections_has_content',
      sql`${t.contentMd} IS NOT NULL OR ${t.attachmentFileId} IS NOT NULL`,
    ),
    check(
      'corrections_ai_model_iff_ai',
      sql`(${t.category} = 'IA') = (${t.aiModel} IS NOT NULL)`,
    ),
    check(
      'corrections_validated_pair',
      sql`(${t.validatedAt} IS NULL) OR (${t.category} IN ('OFFICIELLE', 'VALIDEE_ENSEIGNANT'))`,
    ),
    check(
      'corrections_published_complete',
      sql`${t.status} <> 'PUBLISHED' OR ${t.publishedAt} IS NOT NULL`,
    ),
    check(
      'corrections_archived_consistent',
      sql`(${t.status} = 'ARCHIVED') = (${t.archivedAt} IS NOT NULL)`,
    ),
    index('corrections_document_status_idx').on(t.documentId, t.status),
    index('corrections_author_idx').on(t.authorId),
  ],
);

export const correctionRevisions = pgTable(
  'correction_revisions',
  {
    id: id(),
    correctionId: uuid('correction_id')
      .notNull()
      .references(() => corrections.id, { onDelete: 'cascade' }),
    revisionNo: integer('revision_no').notNull(),
    title: varchar('title', { length: 300 }).notNull(),
    contentMd: text('content_md'),
    editedBy: uuid('edited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('correction_revisions_unique').on(t.correctionId, t.revisionNo),
  ],
);
