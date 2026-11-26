import createClient from 'openapi-fetch';
import type { paths } from './schema';

/**
 * Client de l'API pour le navigateur : même origine (Nginx en production,
 * réécriture Next.js en développement), cookie de session envoyé automatiquement.
 */
export const browserApi = createClient<paths>({ baseUrl: '', credentials: 'same-origin' });

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

/** Erreur de l'API sous une forme exploitable par les formulaires. */
export function readApiError(error: unknown): ApiErrorBody {
  if (error && typeof error === 'object' && 'message' in error && 'code' in error) {
    return error as ApiErrorBody;
  }
  return {
    statusCode: 0,
    code: 'NETWORK_ERROR',
    message: 'Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.',
  };
}

/** Erreurs de validation champ par champ ({ path: message }). */
export function fieldErrors(error: ApiErrorBody): Record<string, string> {
  if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
    return Object.fromEntries(
      (error.details as { path: string; message: string }[]).map((d) => [d.path.split('.')[0], d.message]),
    );
  }
  const field = (error.details as { field?: string } | undefined)?.field;
  return field ? { [field]: error.message } : {};
}
