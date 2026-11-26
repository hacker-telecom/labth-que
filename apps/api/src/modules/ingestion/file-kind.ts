import { fileTypeFromBuffer } from 'file-type';

export const FILE_KINDS = {
  pdf: { mime: 'application/pdf', extension: 'pdf', label: 'PDF' },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
    label: 'Word (DOCX)',
  },
  jpg: { mime: 'image/jpeg', extension: 'jpg', label: 'image JPEG' },
  png: { mime: 'image/png', extension: 'png', label: 'image PNG' },
} as const;

export type FileKind = keyof typeof FILE_KINDS;

/**
 * Type RÉEL d'un fichier, d'après ses octets (signature), jamais d'après son
 * nom ni le type annoncé par le navigateur : un exécutable renommé en .pdf
 * est refusé. Retourne undefined pour tout format non accepté.
 */
export async function detectFileKind(content: Buffer): Promise<FileKind | undefined> {
  const detected = await fileTypeFromBuffer(content);
  if (!detected) return undefined;
  for (const [kind, meta] of Object.entries(FILE_KINDS) as [FileKind, (typeof FILE_KINDS)[FileKind]][]) {
    if (detected.mime === meta.mime) return kind;
  }
  return undefined;
}

export function kindFromMime(mime: string): FileKind | undefined {
  return (Object.entries(FILE_KINDS) as [FileKind, { mime: string }][]).find(([, meta]) => meta.mime === mime)?.[0];
}

/** Nom de fichier sûr pour l'en-tête Content-Disposition et le stockage. */
export function safeFilename(name: string, kind: FileKind): string {
  const base = name
    .normalize('NFC')
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[^\p{L}\p{N} ._-]+/gu, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .replace(/^[\s.-]+/, '')
    .trim()
    .slice(0, 120);
  return `${base || 'document'}.${FILE_KINDS[kind].extension}`;
}
