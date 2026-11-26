import { pgEnum } from 'drizzle-orm/pg-core';

export const userStatus = pgEnum('user_status', [
  'PENDING_EMAIL',
  'ACTIVE',
  'SUSPENDED',
]);

export const authTokenKind = pgEnum('auth_token_kind', [
  'EMAIL_VERIFY',
  'PASSWORD_RESET',
]);

export const facultyKind = pgEnum('faculty_kind', [
  'FACULTE',
  'ECOLE',
  'INSTITUT',
]);

export const evalType = pgEnum('eval_type', [
  'DEVOIR_SURVEILLE',
  'EXAMEN_FINAL',
  'RATTRAPAGE',
  'TRAVAUX_PRATIQUES',
  'TRAVAUX_DIRIGES',
  'CONCOURS',
  'AUTRE',
]);

/** État de publication d'un document ou d'un corrigé. */
export const publicationStatus = pgEnum('publication_status', [
  'DRAFT',
  'PENDING_REVIEW',
  'PUBLISHED',
  'REJECTED',
  'ARCHIVED',
]);

export const scanStatus = pgEnum('scan_status', [
  'PENDING',
  'CLEAN',
  'INFECTED',
  'ERROR',
  /** Antivirus désactivé : possible uniquement hors production (configuration). */
  'SKIPPED',
]);

export const processingStatus = pgEnum('processing_status', [
  'PENDING',
  'RUNNING',
  'DONE',
  'FAILED',
  'SKIPPED',
]);

export const correctionCategory = pgEnum('correction_category', [
  'OFFICIELLE',
  'VALIDEE_ENSEIGNANT',
  'COMMUNAUTAIRE',
  'IA',
]);

export const submissionKind = pgEnum('submission_kind', [
  'DOCUMENT',
  'CORRECTION',
]);

export const submissionStatus = pgEnum('submission_status', [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
]);

export const reportTarget = pgEnum('report_target', ['DOCUMENT', 'CORRECTION']);

export const reportReason = pgEnum('report_reason', [
  'ERREUR_METADONNEES',
  'MAUVAIS_FICHIER',
  'FICHIER_ILLISIBLE',
  'CORRIGE_FAUX',
  'DOUBLON',
  'CONTENU_INAPPROPRIE',
  'AUTRE',
]);

export const reportStatus = pgEnum('report_status', [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'DISMISSED',
]);

export const aiMessageRole = pgEnum('ai_message_role', [
  'USER',
  'ASSISTANT',
]);
