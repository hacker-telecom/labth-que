import 'server-only';
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

/**
 * Client de l'API pour le rendu serveur. Ses types sont générés depuis le
 * document OpenAPI de l'API (`npm run generate -w @aube/openapi-types`) :
 * une route ou un champ renommé dans l'API casse la compilation du web.
 */
export const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

export const serverApi = createClient<paths>({ baseUrl: apiInternalUrl });

export type ApiSchemas = components['schemas'];
