import { z } from 'zod';

export const evalTypeSchema = z.enum([
  'DEVOIR_SURVEILLE',
  'EXAMEN_FINAL',
  'RATTRAPAGE',
  'TRAVAUX_PRATIQUES',
  'TRAVAUX_DIRIGES',
  'CONCOURS',
  'AUTRE',
]);

/** Champs de formulaire multipart : une chaîne vide vaut « non renseigné ». */
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

const academicYear = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, 'format attendu : 2024-2025')
  .refine((v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1, 'les deux années doivent se suivre (ex. 2024-2025)');

const keywordsFromText = z
  .string()
  .max(1000)
  .transform((v) =>
    [...new Set(v.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, 20).map((k) => k.slice(0, 50)),
  );

const booleanField = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Métadonnées envoyées avec le fichier (multipart/form-data). */
export const uploadDocumentSchema = z.object({
  title: z.string().trim().min(3).max(300),
  description: blank(z.string().trim().max(5000)),
  subjectId: z.uuid(),
  semesterId: z.uuid(),
  academicYear,
  examYear: blank(z.coerce.number().int().min(1950).max(2100)),
  evalType: evalTypeSchema,
  teacherName: blank(z.string().trim().max(200)),
  durationMinutes: blank(z.coerce.number().int().min(1).max(1440)),
  keywords: blank(keywordsFromText),
  /** Publier automatiquement dès que le fichier est analysé et traité. */
  publish: blank(booleanField),
  /** Déposer malgré un fichier identique déjà présent. */
  allowDuplicate: blank(booleanField),
});
export type UploadDocumentInput = z.output<typeof uploadDocumentSchema>;

export const addVersionSchema = z.object({
  changeNote: blank(z.string().trim().max(1000)),
});

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(3).max(300).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  subjectId: z.uuid().optional(),
  semesterId: z.uuid().optional(),
  academicYear: academicYear.optional(),
  examYear: z.number().int().min(1950).max(2100).nullable().optional(),
  evalType: evalTypeSchema.optional(),
  teacherName: z.string().trim().max(200).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  keywords: z.array(z.string().trim().toLowerCase().min(1).max(50)).max(20).optional(),
});

export const archiveSchema = z.object({ reason: z.string().trim().min(3).max(1000) });

export const searchQuerySchema = z.object({
  q: blank(z.string().trim().min(1).max(200)),
  facultyId: blank(z.uuid()),
  programId: blank(z.uuid()),
  levelId: blank(z.uuid()),
  semesterId: blank(z.uuid()),
  subjectId: blank(z.uuid()),
  evalType: blank(evalTypeSchema),
  examYear: blank(z.coerce.number().int().min(1950).max(2100)),
  academicYear: blank(academicYear),
  teacher: blank(z.string().trim().min(2).max(100)),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchQuery = z.output<typeof searchQuerySchema>;

export const adminListQuerySchema = z.object({
  status: blank(z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'])),
  q: blank(z.string().trim().min(1).max(200)),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export const fileQuerySchema = z.object({
  /** preview : PDF de prévisualisation (DOCX converti, scan rendu interrogeable) ; original : fichier déposé. */
  variant: z.enum(['preview', 'original']).default('preview'),
  /** 1 : téléchargement (compté), sinon affichage dans le navigateur. */
  download: blank(z.enum(['0', '1'])),
});

export const reportSchema = z.object({
  reason: z.enum(['ERREUR_METADONNEES', 'MAUVAIS_FICHIER', 'FICHIER_ILLISIBLE', 'CORRIGE_FAUX', 'DOUBLON', 'CONTENU_INAPPROPRIE', 'AUTRE']),
  message: blank(z.string().trim().max(2000)),
});

export const reportsQuerySchema = z.object({
  status: blank(z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'])),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const updateReportSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']),
  resolutionNote: z.string().trim().max(2000).optional(),
});

// ---------------------------------------------------------------------------
// Réponses

const ref = z.object({ id: z.uuid(), name: z.string(), code: z.string().nullable() });

export const documentSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  academicYear: z.string(),
  examYear: z.number().int().nullable(),
  evalType: evalTypeSchema,
  teacherName: z.string().nullable(),
  durationMinutes: z.number().int().nullable(),
  publishedAt: z.string().nullable(),
  subject: ref,
  semester: z.object({ id: z.uuid(), code: z.string(), label: z.string() }),
  level: z.object({ id: z.uuid(), code: z.string(), label: z.string() }),
  programs: z.array(
    z.object({ id: z.uuid(), name: z.string(), slug: z.string(), faculty: z.object({ id: z.uuid(), name: z.string(), slug: z.string() }) }),
  ),
  file: z.object({ mimeType: z.string(), pageCount: z.number().int().nullable(), hasPreview: z.boolean() }).nullable(),
  /** Extrait du texte où figurent les termes cherchés, entre [[ et ]]. */
  excerpt: z.string().nullable(),
});

export const searchResultSchema = z.object({
  items: z.array(documentSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});

export const documentDetailSchema = documentSummarySchema.extend({
  description: z.string().nullable(),
  keywords: z.array(z.string()),
  downloadCount: z.number().int(),
  versionCount: z.number().int(),
});

const versionSchema = z.object({
  id: z.uuid(),
  versionNo: z.number().int(),
  isCurrent: z.boolean(),
  changeNote: z.string().nullable(),
  createdAt: z.string(),
  file: z.object({
    id: z.uuid(),
    originalFilename: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int(),
    scanStatus: z.enum(['PENDING', 'CLEAN', 'INFECTED', 'ERROR', 'SKIPPED']),
    scanSignature: z.string().nullable(),
    processingStatus: z.enum(['PENDING', 'RUNNING', 'DONE', 'FAILED', 'SKIPPED']),
    processingError: z.string().nullable(),
    pageCount: z.number().int().nullable(),
    ocrApplied: z.boolean(),
  }),
});

export const adminDocumentSchema = documentDetailSchema.extend({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED']),
  archivedAt: z.string().nullable(),
  archiveReason: z.string().nullable(),
  author: z.object({ id: z.uuid(), firstName: z.string(), lastName: z.string() }),
  versions: z.array(versionSchema),
});

export const similarDocumentSchema = z.object({ id: z.uuid(), title: z.string(), similarity: z.number() });

export const uploadResultSchema = z.object({
  document: adminDocumentSchema,
  /** Sujets au titre proche (même matière, même année, même type) : à vérifier. */
  similar: z.array(similarDocumentSchema),
  /** false si la file de traitement était injoignable : relancer avec /reprocess. */
  processingQueued: z.boolean(),
});

export const adminListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      status: adminDocumentSchema.shape.status,
      academicYear: z.string(),
      evalType: evalTypeSchema,
      subjectName: z.string(),
      updatedAt: z.string(),
      scanStatus: versionSchema.shape.file.shape.scanStatus.nullable(),
      processingStatus: versionSchema.shape.file.shape.processingStatus.nullable(),
    }),
  ),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});

export const reportOutSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid().nullable(),
  documentTitle: z.string().nullable(),
  reason: reportSchema.shape.reason,
  message: z.string().nullable(),
  status: updateReportSchema.shape.status,
  resolutionNote: z.string().nullable(),
  createdAt: z.string(),
});
