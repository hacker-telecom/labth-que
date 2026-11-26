import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, inArray } from 'drizzle-orm';
import type { AppConfig } from '../../config/env.js';
import type { Database, Transaction } from '../../database/client.js';
import { auditLogs, documents, files } from '../../database/schema/index.js';
import { scanWithClamd } from '../../infra/antivirus/clamav.js';
import { DATABASE } from '../../infra/database/database.module.js';
import type { IngestionJob } from '../../infra/queue/queue.js';
import { StorageService } from '../../infra/storage/storage.service.js';
import { type FileKind, kindFromMime } from './file-kind.js';
import {
  docxToPdf,
  joinPages,
  looksScanned,
  ocrImage,
  ocrPdf,
  pdfPageCount,
  pdfTextByPage,
} from './tools.js';

/** Texte extrait conservé : largement assez pour la recherche et le RAG. */
const MAX_EXTRACTED_CHARS = 2_000_000;
const TOOL_TIMEOUT_MS = 5 * 60_000;

export const previewKeyFor = (fileId: string) => `files/${fileId}/preview.pdf`;

/**
 * Traitement d'un fichier déposé, exécuté par le worker (jamais dans l'API) :
 *  1. analyse antivirus ; un fichier infecté est supprimé du stockage et ne
 *     sera jamais servi ;
 *  2. extraction du texte page par page, OCR si le PDF est scanné, conversion
 *     des DOCX en PDF de prévisualisation ;
 *  3. promotion de la version et publication, si elles étaient demandées.
 * Un échec d'extraction n'empêche pas la publication d'un fichier sain : le
 * sujet reste consultable, seulement moins bien trouvé par la recherche.
 */
@Injectable()
export class IngestionProcessor {
  private readonly logger = new Logger('Ingestion');
  private readonly clamav?: { host: string; port: number };
  private readonly ocrLanguages: string;
  private readonly ocrMaxPages: number;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: StorageService,
    config: ConfigService<AppConfig, true>,
  ) {
    const host = config.get('CLAMAV_HOST', { infer: true });
    if (host)
      this.clamav = { host, port: config.get('CLAMAV_PORT', { infer: true }) };
    this.ocrLanguages = config.get('OCR_LANGUAGES', { infer: true });
    this.ocrMaxPages = config.get('OCR_MAX_PAGES', { infer: true });
  }

  /** `finalAttempt` : dernière tentative, une erreur d'antivirus devient définitive. */
  async process(job: IngestionJob, finalAttempt: boolean): Promise<void> {
    const [file] = await this.db
      .select()
      .from(files)
      .where(eq(files.id, job.fileId));
    if (!file) {
      this.logger.warn(`Fichier ${job.fileId} introuvable : tâche ignorée`);
      return;
    }
    const kind = kindFromMime(file.mimeType);
    if (!kind) throw new Error(`Type non pris en charge : ${file.mimeType}`);
    const content = await this.storage.getBuffer(file.storageKey);

    // 1. Antivirus ---------------------------------------------------------
    if (file.scanStatus === 'PENDING' || file.scanStatus === 'ERROR') {
      const verdict = await this.scan(job, content, finalAttempt);
      if (verdict === 'infected' || verdict === 'error') return;
    } else if (file.scanStatus === 'INFECTED') {
      return;
    }

    // 2. Extraction ----------------------------------------------------------
    await this.db
      .update(files)
      .set({ processingStatus: 'RUNNING', processingError: null })
      .where(eq(files.id, file.id));
    const workDir = await mkdtemp(join(tmpdir(), 'aube-ingestion-'));
    let outcome: Partial<typeof files.$inferInsert>;
    try {
      const result = await this.extract(kind, content, file.id, workDir);
      outcome = {
        processingStatus: 'DONE',
        processingError: result.note ?? null,
        pageCount: result.pageCount,
        ocrApplied: result.ocrApplied,
        previewKey: result.previewKey,
        extractedText: result.text.slice(0, MAX_EXTRACTED_CHARS),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        { err: error, fileId: file.id },
        'Extraction impossible',
      );
      // Le document reste lisible, mais n'est pas trouvable par son contenu.
      outcome = {
        processingStatus: 'FAILED',
        processingError: message.slice(0, 1000),
      };
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }

    // 3. Résultat, promotion et publication, dans une seule transaction : une version
    // n'apparaît jamais « traitée » sans être devenue courante (et publiée si demandé).
    await this.db.transaction(async (tx) => {
      await tx.update(files).set(outcome).where(eq(files.id, file.id));
      await this.promote(tx, job);
    });
  }

  private async scan(
    job: IngestionJob,
    content: Buffer,
    finalAttempt: boolean,
  ): Promise<'clean' | 'infected' | 'error'> {
    if (!this.clamav) {
      this.logger.warn(
        `Antivirus désactivé (hors production) : fichier ${job.fileId} non analysé`,
      );
      await this.db
        .update(files)
        .set({ scanStatus: 'SKIPPED', scannedAt: new Date() })
        .where(eq(files.id, job.fileId));
      return 'clean';
    }
    let verdict;
    try {
      verdict = await scanWithClamd(content, this.clamav);
    } catch (error) {
      if (!finalAttempt) throw error; // nouvelle tentative par la file
      await this.db
        .update(files)
        .set({
          scanStatus: 'ERROR',
          processingStatus: 'FAILED',
          processingError: 'Analyse antivirus impossible.',
        })
        .where(eq(files.id, job.fileId));
      this.logger.error(
        { err: error, fileId: job.fileId },
        'Analyse antivirus impossible : fichier bloqué',
      );
      return 'error';
    }

    if (verdict.clean) {
      await this.db
        .update(files)
        .set({ scanStatus: 'CLEAN', scannedAt: new Date() })
        .where(eq(files.id, job.fileId));
      return 'clean';
    }

    // Fichier infecté : contenu effacé, métadonnées gardées pour l'audit.
    const [file] = await this.db
      .select({ storageKey: files.storageKey })
      .from(files)
      .where(eq(files.id, job.fileId));
    await this.storage.delete(file.storageKey);
    await this.db.transaction(async (tx) => {
      await tx
        .update(files)
        .set({
          scanStatus: 'INFECTED',
          scanSignature: verdict.signature,
          scannedAt: new Date(),
          processingStatus: 'SKIPPED',
        })
        .where(eq(files.id, job.fileId));
      // Un nouveau document dont le seul fichier est infecté est refusé.
      await tx
        .update(documents)
        .set({ status: 'REJECTED' })
        .where(
          and(
            eq(documents.id, job.documentId),
            inArray(documents.status, ['DRAFT', 'PENDING_REVIEW']),
            eq(documents.currentVersionId, job.documentVersionId),
          ),
        );
      await tx.insert(auditLogs).values({
        actorId: null,
        action: 'documents.file.infected',
        targetType: 'file',
        targetId: job.fileId,
        after: { signature: verdict.signature, documentId: job.documentId },
      });
    });
    this.logger.warn(
      { fileId: job.fileId, signature: verdict.signature },
      'Fichier infecté supprimé',
    );
    return 'infected';
  }

  private async extract(
    kind: FileKind,
    content: Buffer,
    fileId: string,
    workDir: string,
  ) {
    const options = {
      languages: this.ocrLanguages,
      timeoutMs: TOOL_TIMEOUT_MS,
    };

    if (kind === 'jpg' || kind === 'png') {
      const imagePath = join(workDir, `image.${kind}`);
      await writeFile(imagePath, content);
      return {
        text: await ocrImage(imagePath, options),
        pageCount: 1,
        ocrApplied: true,
        previewKey: null,
      };
    }

    let pdfPath = join(workDir, 'source.pdf');
    let previewKey: string | null = null;
    if (kind === 'docx') {
      const docxPath = join(workDir, 'source.docx');
      await writeFile(docxPath, content);
      pdfPath = await docxToPdf(docxPath, workDir, TOOL_TIMEOUT_MS);
      await this.storage.put(
        previewKeyFor(fileId),
        await readFile(pdfPath),
        'application/pdf',
      );
      previewKey = previewKeyFor(fileId);
    } else {
      await writeFile(pdfPath, content);
    }

    const pageCount = await pdfPageCount(pdfPath);
    let pages = await pdfTextByPage(pdfPath);
    if (!looksScanned(pages))
      return {
        text: joinPages(pages),
        pageCount,
        ocrApplied: false,
        previewKey,
      };

    if (pageCount > this.ocrMaxPages) {
      return {
        text: joinPages(pages),
        pageCount,
        ocrApplied: false,
        previewKey,
        note: `OCR non appliqué : ${pageCount} pages (limite ${this.ocrMaxPages}).`,
      };
    }
    const ocrDir = join(workDir, 'ocr');
    await mkdir(ocrDir);
    const ocr = await ocrPdf(pdfPath, ocrDir, options);
    pages = ocr.pages;
    // Le PDF interrogeable (couche de texte) remplace l'original pour la prévisualisation.
    await this.storage.put(
      previewKeyFor(fileId),
      await readFile(ocr.searchablePdf),
      'application/pdf',
    );
    return {
      text: joinPages(pages),
      pageCount,
      ocrApplied: true,
      previewKey: previewKeyFor(fileId),
    };
  }

  private async promote(tx: Transaction, job: IngestionJob): Promise<void> {
    const [doc] = await tx
      .select()
      .from(documents)
      .where(eq(documents.id, job.documentId))
      .for('update');
    if (!doc) return;
    const update: Partial<typeof documents.$inferInsert> = {};
    if (job.makeCurrent && doc.currentVersionId !== job.documentVersionId) {
      update.currentVersionId = job.documentVersionId;
    }
    const publish =
      job.publishWhenReady &&
      (doc.status === 'DRAFT' || doc.status === 'PENDING_REVIEW');
    if (publish) {
      Object.assign(update, {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedBy: job.requestedBy,
      });
    }
    if (Object.keys(update).length === 0) return;
    await tx.update(documents).set(update).where(eq(documents.id, doc.id));
    await tx.insert(auditLogs).values({
      actorId: job.requestedBy,
      action: publish
        ? 'documents.document.publish'
        : 'documents.version.promote',
      targetType: 'document',
      targetId: doc.id,
      before: { status: doc.status, currentVersionId: doc.currentVersionId },
      after: {
        status: update.status ?? doc.status,
        currentVersionId: update.currentVersionId ?? doc.currentVersionId,
        automatic: true,
      },
    });
    // Changer la version courante recalcule l'index de recherche du document (trigger).
  }
}
