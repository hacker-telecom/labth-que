import type { paths } from './api/schema';

/** Types tirés du contrat de l'API (document OpenAPI) : un champ renommé casse la compilation. */
export type SearchResult =
  paths['/api/documents']['get']['responses'][200]['content']['application/json'];
export type DocumentSummary = SearchResult['items'][number];
export type DocumentDetail =
  paths['/api/documents/{id}']['get']['responses'][200]['content']['application/json'];
export type AdminDocument =
  paths['/api/admin/documents/{id}']['get']['responses'][200]['content']['application/json'];
export type AdminDocumentList =
  paths['/api/admin/documents']['get']['responses'][200]['content']['application/json'];
export type UploadResult =
  paths['/api/admin/documents']['post']['responses'][201]['content']['application/json'];
export type Report =
  paths['/api/admin/reports']['get']['responses'][200]['content']['application/json'][number];
export type SearchParams = NonNullable<paths['/api/documents']['get']['parameters']['query']>;

export type EvalType = DocumentSummary['evalType'];
export type DocumentStatus = AdminDocument['status'];
export type ReportReason = Report['reason'];
export type ReportStatus = Report['status'];
export type ScanStatus = AdminDocument['versions'][number]['file']['scanStatus'];
export type ProcessingStatus = AdminDocument['versions'][number]['file']['processingStatus'];

export const evalTypeLabel: Record<EvalType, string> = {
  DEVOIR_SURVEILLE: 'Devoir surveillé',
  EXAMEN_FINAL: 'Examen final',
  RATTRAPAGE: 'Rattrapage',
  TRAVAUX_PRATIQUES: 'Travaux pratiques',
  TRAVAUX_DIRIGES: 'Travaux dirigés',
  CONCOURS: 'Concours',
  AUTRE: 'Autre épreuve',
};
export const evalTypes = Object.keys(evalTypeLabel) as EvalType[];

export const statusLabel: Record<DocumentStatus, string> = {
  DRAFT: 'Brouillon',
  PENDING_REVIEW: 'En traitement',
  PUBLISHED: 'Publié',
  REJECTED: 'Refusé',
  ARCHIVED: 'Archivé',
};

export const reportReasonLabel: Record<ReportReason, string> = {
  ERREUR_METADONNEES: 'Informations erronées (année, filière, matière…)',
  MAUVAIS_FICHIER: 'Ce n’est pas le bon fichier',
  FICHIER_ILLISIBLE: 'Fichier illisible ou incomplet',
  CORRIGE_FAUX: 'Corrigé faux',
  DOUBLON: 'Doublon d’un autre sujet',
  CONTENU_INAPPROPRIE: 'Contenu inapproprié',
  AUTRE: 'Autre problème',
};

export const reportStatusLabel: Record<ReportStatus, string> = {
  OPEN: 'Nouveau',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolu',
  DISMISSED: 'Écarté',
};

/** Format de fichier lisible par un humain. */
export function formatLabel(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('wordprocessingml')) return 'Word';
  if (mimeType === 'image/png') return 'Image PNG';
  if (mimeType === 'image/jpeg') return 'Photo JPEG';
  return mimeType;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Ouagadougou' });
}

/**
 * Découpe un extrait de recherche : les termes trouvés arrivent de l'API entre
 * [[ et ]]. Le texte reste du texte (jamais injecté comme HTML).
 */
export function splitExcerpt(excerpt: string): { text: string; match: boolean }[] {
  return excerpt
    .split(/(\[\[.*?\]\])/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('[[') && part.endsWith(']]') ? { text: part.slice(2, -2), match: true } : { text: part, match: false },
    );
}

/** Années universitaires proposées dans les filtres : de l'année en cours à 15 ans en arrière. */
export function recentAcademicYears(now = new Date()): string[] {
  // L'année universitaire commence en octobre.
  const start = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  return Array.from({ length: 15 }, (_, i) => `${start - i}-${start - i + 1}`);
}

export const documentPath = (id: string) => `/sujets/${id}`;
export const fileUrl = (id: string, options: { original?: boolean; download?: boolean } = {}) => {
  const params = new URLSearchParams();
  if (options.original) params.set('variant', 'original');
  if (options.download) params.set('download', '1');
  const query = params.toString();
  return `/api/documents/${id}/file${query ? `?${query}` : ''}`;
};

/** Un fichier de prévisualisation est un PDF, sauf pour les images servies telles quelles. */
export function previewKind(file: DocumentSummary['file']): 'pdf' | 'image' | null {
  if (!file?.hasPreview) return null;
  return file.mimeType.startsWith('image/') ? 'image' : 'pdf';
}
