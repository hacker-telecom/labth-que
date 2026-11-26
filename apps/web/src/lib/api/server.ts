import 'server-only';
import { cookies } from 'next/headers';
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

/**
 * Clients de l'API pour le rendu serveur. Leurs types sont générés depuis le
 * document OpenAPI de l'API (`npm run generate -w @aube/openapi-types`) :
 * une route ou un champ renommé dans l'API casse la compilation du portail.
 */
export const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

/** Appels publics (aucune donnée de l'utilisateur) : utilisables dans un cache partagé. */
export const serverApi = createClient<paths>({ baseUrl: apiInternalUrl });

/**
 * Appels au nom de l'utilisateur : transmet son cookie de session à l'API.
 * Ne jamais utiliser dans une fonction mise en cache (`'use cache'`).
 */
export async function userApi() {
  const cookieHeader = (await cookies()).toString();
  return createClient<paths>({
    baseUrl: apiInternalUrl,
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  });
}

export type ApiSchemas = components['schemas'];
