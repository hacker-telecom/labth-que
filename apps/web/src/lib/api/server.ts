import 'server-only';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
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
 * Transmet à l'API la chaîne X-Forwarded-For reçue par le portail (posée par
 * Nginx). Sans elle, l'API verrait tous les visiteurs derrière la seule adresse
 * du serveur du portail, et ses limites par adresse IP les bloqueraient tous
 * ensemble. Le portail joue le même rôle de relais que Nginx : la chaîne garde
 * le même nombre d'intermédiaires de confiance (TRUST_PROXY côté API).
 */
async function forwardedFor(): Promise<Record<string, string>> {
  const value = (await headers()).get('x-forwarded-for');
  return value ? { 'x-forwarded-for': value } : {};
}

/** Appels publics faits à la requête (non mis en cache), avec l'adresse du visiteur. */
export async function requestApi() {
  await connection();
  return createClient<paths>({ baseUrl: apiInternalUrl, headers: await forwardedFor() });
}

/**
 * Appels au nom de l'utilisateur : transmet son cookie de session à l'API.
 * Ne jamais utiliser dans une fonction mise en cache (`'use cache'`).
 */
export async function userApi() {
  // Toujours à la requête : jamais pendant un pré-rendu (ni sa validation en développement).
  await connection();
  const cookieHeader = (await cookies()).toString();
  return createClient<paths>({
    baseUrl: apiInternalUrl,
    headers: { ...(await forwardedFor()), ...(cookieHeader ? { cookie: cookieHeader } : {}) },
  });
}

export type ApiSchemas = components['schemas'];
