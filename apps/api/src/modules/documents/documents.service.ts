import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { desc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import type { z } from 'zod';
import { AppException } from '../../common/errors/app.exception.js';
import type { Database } from '../../database/client.js';
import { documents, documentVersions, files, reports } from '../../database/schema/index.js';
import { DATABASE } from '../../infra/database/database.module.js';
import { INGESTION, type IngestionJob } from '../../infra/queue/queue.js';
import { StorageService } from '../../infra/storage/storage.service.js';
import { AuditService } from '../audit/audit.service.js';
import { detectFileKind, FILE_KINDS, safeFilename } from '../ingestion/file-kind.js';
import type {
  adminDocumentSchema,
  adminListQuerySchema,
  documentDetailSchema,
  documentSummarySchema,
  SearchQuery,
  searchResultSchema,
  updateDocumentSchema,
  UploadDocumentInput,
  updateReportSchema,
} from './documents.schemas.js';

type Summary = z.infer<typeof documentSummarySchema>;
type AdminDocument = z.infer<typeof adminDocumentSchema>;
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

interface Actor {
  id: string;
  req: Request;
}

/** Statuts d'analyse qui autorisent l'envoi d'un fichier. */
const SERVABLE_SCAN = sql`f.scan_status IN ('CLEAN', 'SKIPPED')`;

/**
 * Colonnes communes d'un document, avec sa matière, son semestre, son niveau,
 * ses filières (tronc commun : plusieurs) et l'état de son fichier courant.
 */
const SUMMARY_COLUMNS = sql`
  d.id, d.title, d.academic_year, d.exam_year, d.eval_type, d.teacher_name, d.duration_minutes,
  d.published_at, d.description, d.keywords, d.download_count, d.status, d.archived_at, d.archive_reason,
  d.author_id, d.updated_at,
  json_build_object('id', s.id, 'name', s.name, 'code', s.code) AS subject,
  json_build_object('id', se.id, 'code', se.code, 'label', se.label) AS semester,
  json_build_object('id', l.id, 'code', l.code, 'label', l.label) AS level,
  COALESCE((
    SELECT json_agg(json_build_object(
      'id', p.id, 'name', p.name, 'slug', p.slug,
      'faculty', json_build_object('id', fa.id, 'name', fa.name, 'slug', fa.slug)) ORDER BY p.name)
    FROM subject_offerings o JOIN programs p ON p.id = o.program_id JOIN faculties fa ON fa.id = p.faculty_id
    WHERE o.subject_id = d.subject_id AND o.semester_id = d.semester_id
  ), '[]'::json) AS programs,
  CASE WHEN f.id IS NULL THEN NULL ELSE json_build_object(
    'mimeType', f.mime_type, 'pageCount', f.page_count,
    'hasPreview', f.preview_key IS NOT NULL OR f.mime_type IN ('application/pdf', 'image/jpeg', 'image/png')) END AS file`;

const SUMMARY_JOINS = sql`
  JOIN subjects s ON s.id = d.subject_id
  JOIN semesters se ON se.id = d.semester_id
  JOIN academic_levels l ON l.id = se.level_id
  LEFT JOIN document_versions dv ON dv.id = d.current_version_id
  LEFT JOIN files f ON f.id = dv.file_id`;

type Row = Record<string, unknown>;

function toSummary(row: Row): Summary {
  return {
    id: row.id as string,
    title: row.title as string,
    academicYear: row.academic_year as string,
    examYear: (row.exam_year as number | null) ?? null,
    evalType: row.eval_type as Summary['evalType'],
    teacherName: (row.teacher_name as string | null) ?? null,
    durationMinutes: (row.duration_minutes as number | null) ?? null,
    publishedAt: row.published_at ? new Date(row.published_at as string).toISOString() : null,
    subject: row.subject as Summary['subject'],
    semester: row.semester as Summary['semester'],
    level: row.level as Summary['level'],
    programs: row.programs as Summary['programs'],
    file: (row.file as Summary['file']) ?? null,
    excerpt: (row.excerpt as string | null) ?? null,
  };
}

const sha256 = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger('Documents');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(INGESTION) private readonly queue: Queue<IngestionJob>,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  // =========================================================================
  // Consultation publique

  async search(query: SearchQuery): Promise<z.infer<typeof searchResultSchema>> {
    const conditions = [sql`d.status = 'PUBLISHED'`, sql`d.archived_at IS NULL`];
    const tsQuery = query.q ? sql`websearch_to_tsquery('fr_unaccent', ${query.q})` : null;
    if (query.q && tsQuery) {
      // Plein texte (titre, matière, enseignant, contenu, OCR compris) ou titre proche (fautes de frappe).
      conditions.push(sql`(d.search_vector @@ ${tsQuery} OR d.title % ${query.q})`);
    }
    if (query.subjectId) conditions.push(sql`d.subject_id = ${query.subjectId}`);
    if (query.semesterId) conditions.push(sql`d.semester_id = ${query.semesterId}`);
    if (query.levelId) conditions.push(sql`se.level_id = ${query.levelId}`);
    if (query.evalType) conditions.push(sql`d.eval_type = ${query.evalType}`);
    if (query.examYear) conditions.push(sql`d.exam_year = ${query.examYear}`);
    if (query.academicYear) conditions.push(sql`d.academic_year = ${query.academicYear}`);
    if (query.teacher) conditions.push(sql`(d.teacher_name ILIKE ${`%${query.teacher}%`} OR d.teacher_name % ${query.teacher})`);
    if (query.programId) {
      conditions.push(sql`EXISTS (SELECT 1 FROM subject_offerings o
        WHERE o.subject_id = d.subject_id AND o.semester_id = d.semester_id AND o.program_id = ${query.programId})`);
    }
    if (query.facultyId) {
      conditions.push(sql`EXISTS (SELECT 1 FROM subject_offerings o JOIN programs p ON p.id = o.program_id
        WHERE o.subject_id = d.subject_id AND o.semester_id = d.semester_id AND p.faculty_id = ${query.facultyId})`);
    }

    // Avec des mots-clés : par pertinence ; sinon, les plus récents d'abord.
    const order = tsQuery
      ? sql`ts_rank_cd(d.search_vector, ${tsQuery}) + similarity(d.title, ${query.q}) DESC, d.published_at DESC NULLS LAST, d.id`
      : sql`d.published_at DESC NULLS LAST, d.id`;
    const excerpt = tsQuery
      ? sql`CASE WHEN f.extracted_text IS NOT NULL AND d.search_vector @@ ${tsQuery} THEN
          ts_headline('fr_unaccent', left(f.extracted_text, 50000), ${tsQuery},
            'StartSel=[[, StopSel=]], MaxWords=22, MinWords=8, MaxFragments=2, FragmentDelimiter= … ')
        END`
      : sql`NULL`;
    const offset = (query.page - 1) * query.pageSize;

    const { rows } = await this.db.execute(sql`
      SELECT ${SUMMARY_COLUMNS}, ${excerpt} AS excerpt, count(*) OVER () AS total
      FROM documents d ${SUMMARY_JOINS}
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY ${order}
      LIMIT ${query.pageSize} OFFSET ${offset}`);
    return {
      items: rows.map(toSummary),
      total: rows.length > 0 ? Number(rows[0].total) : 0,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getPublished(id: string): Promise<z.infer<typeof documentDetailSchema>> {
    const row = await this.findRow(id, sql`d.status = 'PUBLISHED' AND d.archived_at IS NULL`);
    if (!row) throw this.notFound();
    return this.toDetail(row);
  }

  /**
   * Fichier d'un document publié, dont l'analyse antivirus est passée.
   * Les visiteurs n'ont accès qu'à la version courante.
   */
  async getPublishedFile(id: string, variant: 'preview' | 'original') {
    const { rows } = await this.db.execute(sql`
      SELECT d.title, d.academic_year, d.eval_type, f.id AS file_id, f.storage_key, f.preview_key, f.mime_type, f.original_filename
      FROM documents d
      JOIN document_versions dv ON dv.id = d.current_version_id
      JOIN files f ON f.id = dv.file_id
      WHERE d.id = ${id} AND d.status = 'PUBLISHED' AND d.archived_at IS NULL AND ${SERVABLE_SCAN}`);
    const row = rows[0];
    if (!row) throw this.notFound();
    return this.fileDescriptor(row, variant);
  }

  async recordDownload(documentId: string, fileId: string, userId: string | null, ipHash: string | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO downloads (document_id, file_id, user_id, ip_hash) VALUES (${documentId}, ${fileId}, ${userId}, ${ipHash})`);
      await tx.execute(sql`UPDATE documents SET download_count = download_count + 1 WHERE id = ${documentId}`);
    });
  }

  async report(documentId: string, input: { reason: string; message?: string }, reporterId: string | null, ipHash: string | null) {
    const exists = await this.findRow(documentId, sql`d.status = 'PUBLISHED' AND d.archived_at IS NULL`);
    if (!exists) throw this.notFound();
    const [created] = await this.db
      .insert(reports)
      .values({
        targetType: 'DOCUMENT',
        documentId,
        reason: input.reason as typeof reports.$inferInsert.reason,
        message: input.message ?? null,
        reporterId,
        reporterIpHash: ipHash,
      })
      .returning({ id: reports.id });
    return { id: created.id };
  }

  // =========================================================================
  // Administration

  async create(upload: UploadedFile, input: UploadDocumentInput, actor: Actor) {
    const kind = await this.validateUpload(upload);
    await this.assertOffered(input.subjectId, input.semesterId);
    const hash = sha256(upload.buffer);

    if (!input.allowDuplicate) {
      const { rows: duplicates } = await this.db.execute(sql`
        SELECT DISTINCT d.id, d.title FROM files f
        JOIN document_versions dv ON dv.file_id = f.id JOIN documents d ON d.id = dv.document_id
        WHERE f.sha256 = ${hash} AND d.archived_at IS NULL AND d.status <> 'REJECTED' LIMIT 5`);
      if (duplicates.length > 0) {
        throw new AppException(HttpStatus.CONFLICT, 'DUPLICATE_FILE', 'Ce fichier a déjà été déposé.', {
          documents: duplicates.map((d) => ({ id: d.id, title: d.title })),
        });
      }
    }
    const { rows: similar } = await this.db.execute(sql`
      SELECT id, title, round(similarity(title, ${input.title})::numeric, 2)::float AS similarity FROM documents
      WHERE subject_id = ${input.subjectId} AND academic_year = ${input.academicYear} AND eval_type = ${input.evalType}
        AND archived_at IS NULL AND similarity(title, ${input.title}) >= 0.5
      ORDER BY similarity DESC LIMIT 5`);

    const storageKey = await this.store(upload, kind);
    let ids: { documentId: string; versionId: string; fileId: string };
    try {
      ids = await this.db.transaction(async (tx) => {
        const fileId = await this.insertFile(tx, upload, kind, hash, storageKey, actor.id);
        const [doc] = await tx
          .insert(documents)
          .values({
            title: input.title,
            description: input.description ?? null,
            subjectId: input.subjectId,
            semesterId: input.semesterId,
            academicYear: input.academicYear,
            examYear: input.examYear ?? null,
            evalType: input.evalType,
            teacherName: input.teacherName ?? null,
            durationMinutes: input.durationMinutes ?? null,
            keywords: input.keywords ?? [],
            authorId: actor.id,
            status: input.publish === false ? 'DRAFT' : 'PENDING_REVIEW',
          })
          .returning({ id: documents.id });
        const [version] = await tx
          .insert(documentVersions)
          .values({ documentId: doc.id, versionNo: 1, fileId, createdBy: actor.id })
          .returning({ id: documentVersions.id });
        await tx.update(documents).set({ currentVersionId: version.id }).where(eq(documents.id, doc.id));
        await this.audit.record(
          { actorId: actor.id, action: 'documents.document.create', targetType: 'document', targetId: doc.id, after: { ...input, fileId, sha256: hash } },
          actor.req,
          tx,
        );
        return { documentId: doc.id, versionId: version.id, fileId };
      });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }

    const processingQueued = await this.enqueue({
      fileId: ids.fileId,
      documentId: ids.documentId,
      documentVersionId: ids.versionId,
      publishWhenReady: input.publish !== false,
      makeCurrent: true,
      requestedBy: actor.id,
    });
    return {
      document: await this.getAdmin(ids.documentId),
      similar: similar.map((s) => ({ id: s.id as string, title: s.title as string, similarity: Number(s.similarity) })),
      processingQueued,
    };
  }

  /** Nouvelle version : elle remplace la courante une fois analysée et traitée. */
  async addVersion(documentId: string, upload: UploadedFile, changeNote: string | undefined, actor: Actor) {
    const kind = await this.validateUpload(upload);
    const document = await this.getAdmin(documentId);
    const hash = sha256(upload.buffer);
    const { rows: same } = await this.db.execute(sql`
      SELECT 1 FROM document_versions dv JOIN files f ON f.id = dv.file_id WHERE dv.document_id = ${documentId} AND f.sha256 = ${hash}`);
    if (same.length > 0) {
      throw new AppException(HttpStatus.CONFLICT, 'DUPLICATE_FILE', 'Ce fichier est déjà une version de ce document.');
    }
    const storageKey = await this.store(upload, kind);
    let ids: { versionId: string; fileId: string };
    try {
      ids = await this.db.transaction(async (tx) => {
        const fileId = await this.insertFile(tx, upload, kind, hash, storageKey, actor.id);
        const versionNo = Math.max(0, ...document.versions.map((v) => v.versionNo)) + 1;
        const [version] = await tx
          .insert(documentVersions)
          .values({ documentId, versionNo, fileId, createdBy: actor.id, changeNote: changeNote ?? null })
          .returning({ id: documentVersions.id });
        await this.audit.record(
          { actorId: actor.id, action: 'documents.version.create', targetType: 'document', targetId: documentId, after: { versionNo, fileId, changeNote } },
          actor.req,
          tx,
        );
        return { versionId: version.id, fileId };
      });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
    const processingQueued = await this.enqueue({
      fileId: ids.fileId,
      documentId,
      documentVersionId: ids.versionId,
      publishWhenReady: false,
      makeCurrent: true,
      requestedBy: actor.id,
    });
    return { document: await this.getAdmin(documentId), similar: [], processingQueued };
  }

  async update(id: string, input: z.output<typeof updateDocumentSchema>, actor: Actor) {
    const [before] = await this.db.select().from(documents).where(eq(documents.id, id));
    if (!before) throw this.notFound();
    const subjectId = input.subjectId ?? before.subjectId;
    const semesterId = input.semesterId ?? before.semesterId;
    if (input.subjectId || input.semesterId) await this.assertOffered(subjectId, semesterId);
    const changes = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    if (Object.keys(changes).length > 0) {
      await this.db.transaction(async (tx) => {
        await tx.update(documents).set(changes).where(eq(documents.id, id));
        await this.audit.record({ actorId: actor.id, action: 'documents.document.update', targetType: 'document', targetId: id, before: pick(before as Record<string, unknown>, Object.keys(changes)), after: changes }, actor.req, tx);
      });
    }
    return this.getAdmin(id);
  }

  /** Publication manuelle : possible dès que le fichier courant a passé l'antivirus. */
  async publish(id: string, actor: Actor) {
    const doc = await this.getAdmin(id);
    if (doc.status === 'PUBLISHED') return doc;
    if (doc.status === 'ARCHIVED') {
      throw new AppException(HttpStatus.CONFLICT, 'DOCUMENT_ARCHIVED', 'Restaurez d’abord ce document.');
    }
    const current = doc.versions.find((v) => v.isCurrent);
    if (!current || !['CLEAN', 'SKIPPED'].includes(current.file.scanStatus)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'FILE_NOT_READY',
        current?.file.scanStatus === 'INFECTED'
          ? 'Le fichier est infecté : déposez une nouvelle version.'
          : 'Le fichier est encore en cours d’analyse. Réessayez dans un instant.',
      );
    }
    await this.db.transaction(async (tx) => {
      await tx.update(documents).set({ status: 'PUBLISHED', publishedAt: new Date(), publishedBy: actor.id }).where(eq(documents.id, id));
      await this.audit.record({ actorId: actor.id, action: 'documents.document.publish', targetType: 'document', targetId: id, before: { status: doc.status }, after: { status: 'PUBLISHED' } }, actor.req, tx);
    });
    return this.getAdmin(id);
  }

  async archive(id: string, reason: string, actor: Actor) {
    const doc = await this.getAdmin(id);
    await this.db.transaction(async (tx) => {
      await tx.update(documents).set({ status: 'ARCHIVED', archivedAt: new Date(), archiveReason: reason }).where(eq(documents.id, id));
      await this.audit.record({ actorId: actor.id, action: 'documents.document.archive', targetType: 'document', targetId: id, before: { status: doc.status }, after: { status: 'ARCHIVED', reason } }, actor.req, tx);
    });
    return this.getAdmin(id);
  }

  async restore(id: string, actor: Actor) {
    const doc = await this.getAdmin(id);
    if (doc.status !== 'ARCHIVED') return doc;
    const status = doc.publishedAt ? 'PUBLISHED' : 'DRAFT';
    await this.db.transaction(async (tx) => {
      await tx.update(documents).set({ status, archivedAt: null, archiveReason: null }).where(eq(documents.id, id));
      await this.audit.record({ actorId: actor.id, action: 'documents.document.restore', targetType: 'document', targetId: id, before: { status: 'ARCHIVED' }, after: { status } }, actor.req, tx);
    });
    return this.getAdmin(id);
  }

  /** Relance le traitement de la dernière version (ex. file de tâches indisponible au dépôt). */
  async reprocess(id: string, actor: Actor) {
    const doc = await this.getAdmin(id);
    const latest = [...doc.versions].sort((a, b) => b.versionNo - a.versionNo)[0];
    if (!latest || latest.file.scanStatus === 'INFECTED') {
      throw new AppException(HttpStatus.CONFLICT, 'NOTHING_TO_PROCESS', 'Aucune version à traiter.');
    }
    await this.db.update(files).set({ processingStatus: 'PENDING', processingError: null }).where(eq(files.id, latest.file.id));
    const queued = await this.enqueue(
      { fileId: latest.file.id, documentId: id, documentVersionId: latest.id, publishWhenReady: false, makeCurrent: true, requestedBy: actor.id },
      `${latest.file.id}-${Date.now()}`,
    );
    if (!queued) throw new AppException(HttpStatus.SERVICE_UNAVAILABLE, 'QUEUE_UNAVAILABLE', 'La file de traitement est indisponible. Réessayez plus tard.');
    return this.getAdmin(id);
  }

  async listAdmin(query: z.output<typeof adminListQuerySchema>) {
    const conditions = [sql`TRUE`];
    if (query.status) conditions.push(sql`d.status = ${query.status}`);
    if (query.q) conditions.push(sql`(d.title ILIKE ${`%${query.q}%`} OR d.title % ${query.q})`);
    const { rows } = await this.db.execute(sql`
      SELECT d.id, d.title, d.status, d.academic_year, d.eval_type, d.updated_at, s.name AS subject_name,
             f.scan_status, f.processing_status, count(*) OVER () AS total
      FROM documents d JOIN subjects s ON s.id = d.subject_id
      LEFT JOIN document_versions dv ON dv.document_id = d.id
        AND dv.version_no = (SELECT max(version_no) FROM document_versions WHERE document_id = d.id)
      LEFT JOIN files f ON f.id = dv.file_id
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY d.updated_at DESC, d.id
      LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`);
    return {
      items: rows.map((r) => ({
        id: r.id as string,
        title: r.title as string,
        status: r.status as AdminDocument['status'],
        academicYear: r.academic_year as string,
        evalType: r.eval_type as AdminDocument['evalType'],
        subjectName: r.subject_name as string,
        updatedAt: new Date(r.updated_at as string).toISOString(),
        scanStatus: (r.scan_status as AdminDocument['versions'][number]['file']['scanStatus'] | null) ?? null,
        processingStatus: (r.processing_status as AdminDocument['versions'][number]['file']['processingStatus'] | null) ?? null,
      })),
      total: rows.length > 0 ? Number(rows[0].total) : 0,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getAdmin(id: string): Promise<AdminDocument> {
    // Un seul instantané pour toutes les lectures : sinon le traitement du worker, validé
    // entre deux requêtes, donnerait un document « en attente » avec un fichier déjà refusé.
    const { row, author, versionRows, currentId } = await this.db.transaction(
      async (tx) => {
        const row = await this.findRow(id, sql`TRUE`, tx);
        if (!row) throw this.notFound();
        const [author] = await tx.execute(sql`SELECT id, first_name, last_name FROM users WHERE id = ${row.author_id as string}`).then((r) => r.rows);
        const versionRows = await tx
          .select({ version: documentVersions, file: files })
          .from(documentVersions)
          .innerJoin(files, eq(files.id, documentVersions.fileId))
          .where(eq(documentVersions.documentId, id))
          .orderBy(desc(documentVersions.versionNo));
        const currentId = (await tx.select({ id: documents.currentVersionId }).from(documents).where(eq(documents.id, id)))[0]?.id;
        return { row, author, versionRows, currentId };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    const detail = this.toDetail(row);
    return {
      ...detail,
      status: row.status as AdminDocument['status'],
      archivedAt: row.archived_at ? new Date(row.archived_at as string).toISOString() : null,
      archiveReason: (row.archive_reason as string | null) ?? null,
      author: { id: author.id as string, firstName: author.first_name as string, lastName: author.last_name as string },
      versions: versionRows.map(({ version, file }) => ({
        id: version.id,
        versionNo: version.versionNo,
        isCurrent: version.id === currentId,
        changeNote: version.changeNote,
        createdAt: version.createdAt.toISOString(),
        file: {
          id: file.id,
          originalFilename: file.originalFilename,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          scanStatus: file.scanStatus,
          scanSignature: file.scanSignature,
          processingStatus: file.processingStatus,
          processingError: file.processingError,
          pageCount: file.pageCount,
          ocrApplied: file.ocrApplied,
        },
      })),
    };
  }

  /** Fichier d'une version quelconque, pour l'administration (jamais un fichier infecté ou non analysé). */
  async getAdminFile(documentId: string, versionId: string, variant: 'preview' | 'original') {
    const { rows } = await this.db.execute(sql`
      SELECT d.title, d.academic_year, d.eval_type, f.id AS file_id, f.storage_key, f.preview_key, f.mime_type, f.original_filename, f.scan_status
      FROM document_versions dv JOIN documents d ON d.id = dv.document_id JOIN files f ON f.id = dv.file_id
      WHERE dv.id = ${versionId} AND d.id = ${documentId}`);
    const row = rows[0];
    if (!row) throw this.notFound();
    if (!['CLEAN', 'SKIPPED'].includes(row.scan_status as string)) {
      throw new AppException(HttpStatus.CONFLICT, 'FILE_NOT_READY', 'Ce fichier n’a pas passé l’analyse antivirus : il ne peut pas être ouvert.');
    }
    return this.fileDescriptor(row, variant);
  }

  async listReports(status: string | undefined, page: number) {
    const { rows } = await this.db.execute(sql`
      SELECT r.id, r.document_id, d.title AS document_title, r.reason, r.message, r.status, r.resolution_note, r.created_at
      FROM reports r LEFT JOIN documents d ON d.id = r.document_id
      WHERE ${status ? sql`r.status = ${status}` : sql`TRUE`}
      ORDER BY r.created_at DESC LIMIT 50 OFFSET ${(page - 1) * 50}`);
    return rows.map((r) => ({
      id: r.id as string,
      documentId: (r.document_id as string | null) ?? null,
      documentTitle: (r.document_title as string | null) ?? null,
      reason: r.reason as 'AUTRE',
      message: (r.message as string | null) ?? null,
      status: r.status as 'OPEN',
      resolutionNote: (r.resolution_note as string | null) ?? null,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  }

  async updateReport(id: string, input: z.output<typeof updateReportSchema>, actor: Actor) {
    const done = input.status === 'RESOLVED' || input.status === 'DISMISSED';
    const [updated] = await this.db.transaction(async (tx) => {
      const result = await tx
        .update(reports)
        .set({ status: input.status, resolutionNote: input.resolutionNote ?? null, handledBy: actor.id, handledAt: done ? new Date() : null })
        .where(eq(reports.id, id))
        .returning({ id: reports.id });
      if (result.length > 0) {
        await this.audit.record({ actorId: actor.id, action: 'reports.update', targetType: 'report', targetId: id, after: input }, actor.req, tx);
      }
      return result;
    });
    if (!updated) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Signalement introuvable.');
    return (await this.listReports(undefined, 1)).find((r) => r.id === id) ?? null;
  }

  // =========================================================================
  // Outils internes

  private async validateUpload(upload: UploadedFile | undefined) {
    if (!upload || upload.size === 0) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'FILE_REQUIRED', 'Joignez un fichier (PDF, DOCX, JPG ou PNG).', { field: 'file' });
    }
    const kind = await detectFileKind(upload.buffer);
    if (!kind) {
      throw new AppException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        'UNSUPPORTED_FILE_TYPE',
        'Format non accepté. Formats acceptés : PDF, DOCX, JPG et PNG. Le contenu du fichier est vérifié, pas seulement son extension.',
        { field: 'file' },
      );
    }
    return kind;
  }

  private async assertOffered(subjectId: string, semesterId: string) {
    const { rows } = await this.db.execute(sql`
      SELECT 1 FROM subject_offerings WHERE subject_id = ${subjectId} AND semester_id = ${semesterId} AND archived_at IS NULL LIMIT 1`);
    if (rows.length === 0) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'SUBJECT_NOT_OFFERED',
        'Cette matière n’est rattachée à aucune filière pour ce semestre. Rattachez-la d’abord dans la structure universitaire.',
        { field: 'semesterId' },
      );
    }
  }

  private async store(upload: UploadedFile, kind: keyof typeof FILE_KINDS): Promise<string> {
    const key = `files/${randomUUID()}/original.${FILE_KINDS[kind].extension}`;
    try {
      await this.storage.put(key, upload.buffer, FILE_KINDS[kind].mime);
    } catch (error) {
      this.logger.error({ err: error }, 'Écriture impossible dans le stockage');
      throw new AppException(HttpStatus.SERVICE_UNAVAILABLE, 'STORAGE_UNAVAILABLE', 'Le stockage des fichiers est indisponible. Réessayez plus tard.');
    }
    return key;
  }

  private async insertFile(tx: Tx, upload: UploadedFile, kind: keyof typeof FILE_KINDS, hash: string, storageKey: string, uploadedBy: string) {
    const [file] = await tx
      .insert(files)
      .values({
        storageKey,
        originalFilename: safeFilename(upload.originalname, kind),
        mimeType: FILE_KINDS[kind].mime,
        sizeBytes: upload.size,
        sha256: hash,
        uploadedBy,
      })
      .returning({ id: files.id });
    return file.id;
  }

  private async enqueue(job: IngestionJob, jobId: string = job.fileId): Promise<boolean> {
    try {
      await this.queue.add('ingest', job, { jobId });
      return true;
    } catch (error) {
      this.logger.error({ err: error, fileId: job.fileId }, 'File de traitement injoignable : fichier en attente');
      return false;
    }
  }

  private async findRow(id: string, visibility: ReturnType<typeof sql>, db: Database | Tx = this.db): Promise<Row | undefined> {
    const { rows } = await db.execute(sql`
      SELECT ${SUMMARY_COLUMNS}, NULL AS excerpt,
        (SELECT count(*) FROM document_versions WHERE document_id = d.id)::int AS version_count
      FROM documents d ${SUMMARY_JOINS}
      WHERE d.id = ${id} AND ${visibility}`);
    return rows[0];
  }

  private toDetail(row: Row): z.infer<typeof documentDetailSchema> {
    return {
      ...toSummary(row),
      description: (row.description as string | null) ?? null,
      keywords: (row.keywords as string[]) ?? [],
      downloadCount: Number(row.download_count ?? 0),
      versionCount: Number(row.version_count ?? 0),
    };
  }

  private fileDescriptor(row: Row, variant: 'preview' | 'original') {
    const mime = row.mime_type as string;
    const usePreview = variant === 'preview' && row.preview_key;
    const key = (usePreview ? row.preview_key : row.storage_key) as string;
    const contentType = usePreview ? 'application/pdf' : mime;
    const kind = (Object.entries(FILE_KINDS).find(([, m]) => m.mime === contentType)?.[0] ?? 'pdf') as keyof typeof FILE_KINDS;
    const label = `${row.title as string} ${row.academic_year as string}`;
    return { fileId: row.file_id as string, key, contentType, filename: safeFilename(label, kind) };
  }

  private notFound() {
    return new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Document introuvable.');
  }
}

function pick(source: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, source[k]]));
}
