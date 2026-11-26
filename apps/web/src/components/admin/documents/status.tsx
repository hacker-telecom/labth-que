import { StatusPill, type StatusTone } from '@/components/ui/status';
import type { AdminDocument, DocumentStatus, ProcessingStatus, ScanStatus } from '@/lib/documents';
import { statusLabel } from '@/lib/documents';

const statusTone: Record<DocumentStatus, StatusTone> = {
  DRAFT: 'inconnu',
  PENDING_REVIEW: 'inconnu',
  PUBLISHED: 'succes',
  REJECTED: 'erreur',
  ARCHIVED: 'inconnu',
};

export function DocumentStatusPill({ status }: { status: DocumentStatus }) {
  return <StatusPill tone={statusTone[status]}>{statusLabel[status]}</StatusPill>;
}

type VersionFile = AdminDocument['versions'][number]['file'];

/** Le fichier est-il encore entre les mains du worker ? */
export function isProcessing(file: { scanStatus: ScanStatus | null; processingStatus: ProcessingStatus | null }): boolean {
  if (!file.scanStatus || !file.processingStatus) return false;
  if (file.scanStatus === 'INFECTED' || file.scanStatus === 'ERROR') return false;
  return file.scanStatus === 'PENDING' || file.processingStatus === 'PENDING' || file.processingStatus === 'RUNNING';
}

export function scanText(status: ScanStatus, signature?: string | null): { tone: StatusTone; text: string } {
  switch (status) {
    case 'CLEAN':
      return { tone: 'succes', text: 'Aucun virus détecté' };
    case 'SKIPPED':
      return { tone: 'inconnu', text: 'Non analysé : antivirus non configuré sur ce serveur' };
    case 'INFECTED':
      return { tone: 'erreur', text: `Virus détecté${signature ? ` (${signature})` : ''} : fichier supprimé` };
    case 'ERROR':
      return { tone: 'erreur', text: 'Analyse impossible : le fichier reste bloqué' };
    default:
      return { tone: 'inconnu', text: 'Analyse en attente…' };
  }
}

export function processingText(file: Pick<VersionFile, 'processingStatus' | 'processingError' | 'ocrApplied' | 'pageCount'>): {
  tone: StatusTone;
  text: string;
} {
  switch (file.processingStatus as ProcessingStatus) {
    case 'DONE': {
      const pages = file.pageCount ? `, ${file.pageCount} page${file.pageCount > 1 ? 's' : ''}` : '';
      return {
        tone: 'succes',
        text: `${file.ocrApplied ? 'Texte lu par reconnaissance de caractères (OCR)' : 'Texte extrait'}${pages}`,
      };
    }
    case 'FAILED':
      return {
        tone: 'erreur',
        text: `Texte non extrait${file.processingError ? ` : ${file.processingError}` : ''}. Le sujet reste lisible, mais introuvable par son contenu.`,
      };
    case 'SKIPPED':
      return { tone: 'inconnu', text: 'Non traité' };
    case 'RUNNING':
      return { tone: 'inconnu', text: 'Extraction du texte en cours…' };
    default:
      return { tone: 'inconnu', text: 'En attente de traitement…' };
  }
}
