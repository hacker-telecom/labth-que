import type { Request, Response } from 'express';
import { AppException } from '../../common/errors/app.exception.js';
import type { StorageService } from '../../infra/storage/storage.service.js';

/** Une seule plage d'octets, comme celles demandées par les visionneuses PDF. */
const RANGE = /^bytes=\d*-\d*$/;

/**
 * Envoie un fichier stocké, avec prise en charge des plages (HTTP 206), pour
 * que la visionneuse PDF charge les pages à la demande sur mobile.
 * Le fichier est isolé : CSP « sandbox » (aucun script ne peut s'exécuter
 * s'il est ouvert directement), type imposé, nom de fichier encodé.
 */
export async function sendStoredFile(
  storage: StorageService,
  req: Request,
  res: Response,
  file: { key: string; contentType: string; filename: string },
  disposition: 'inline' | 'attachment',
): Promise<void> {
  const rangeHeader = req.headers.range;
  const range = typeof rangeHeader === 'string' && RANGE.test(rangeHeader) && rangeHeader !== 'bytes=-' ? rangeHeader : undefined;

  let object;
  try {
    object = await storage.get(file.key, range);
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 416) {
      res.status(416).setHeader('Content-Range', 'bytes */*').end();
      return;
    }
    throw new AppException(503, 'STORAGE_UNAVAILABLE', 'Le fichier est momentanément indisponible. Réessayez plus tard.');
  }

  const asciiName = file.filename.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '');
  res.status(object.contentRange ? 206 : 200);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Length', String(object.contentLength));
  if (object.contentRange) res.setHeader('Content-Range', object.contentRange);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
  );
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cache-Control', 'private, max-age=300');

  await new Promise<void>((resolve, reject) => {
    object.body.on('error', reject);
    res.on('close', resolve);
    object.body.pipe(res);
  });
}
