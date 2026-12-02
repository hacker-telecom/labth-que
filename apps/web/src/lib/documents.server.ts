import 'server-only';
import { requestApi, userApi } from './api/server';
import type { SearchParams } from './documents';

/**
 * Lectures des documents pour le rendu serveur. Jamais mises en cache : un
 * document publié, archivé ou corrigé doit apparaître (ou disparaître) aussitôt.
 */
export async function searchDocuments(query: SearchParams) {
  const api = await requestApi();
  const { data, error, response } = await api.GET('/api/documents', { params: { query }, cache: 'no-store' });
  if (response.status === 400) return { ok: false as const, reason: 'invalid' as const, error };
  // Limite de requêtes par visiteur atteinte : message clair plutôt qu'une page d'erreur.
  if (response.status === 429) return { ok: false as const, reason: 'rate-limited' as const, error };
  if (!data) throw new Error(`Recherche indisponible (HTTP ${response.status})`);
  return { ok: true as const, data };
}

/** Un document publié, ou null s'il n'existe pas (ou n'est pas public). */
export async function getPublishedDocument(id: string) {
  const api = await requestApi();
  const { data, response } = await api.GET('/api/documents/{id}', { params: { path: { id } }, cache: 'no-store' });
  if (response.status === 404 || response.status === 400) return null;
  if (!data) throw new Error(`Document indisponible (HTTP ${response.status})`);
  return data;
}

export async function listAdminDocuments(query: { status?: string; q?: string; page?: number }) {
  const api = await userApi();
  const { data, response } = await api.GET('/api/admin/documents', {
    params: { query: query as never },
    cache: 'no-store',
  });
  if (!data) throw new Error(`Liste des documents indisponible (HTTP ${response.status})`);
  return data;
}

export async function getAdminDocument(id: string) {
  const api = await userApi();
  const { data, response } = await api.GET('/api/admin/documents/{id}', { params: { path: { id } }, cache: 'no-store' });
  if (response.status === 404 || response.status === 400) return null;
  if (!data) throw new Error(`Document indisponible (HTTP ${response.status})`);
  return data;
}

export async function listReports(status?: string) {
  const api = await userApi();
  const { data, response } = await api.GET('/api/admin/reports', {
    params: { query: (status ? { status } : {}) as never },
    cache: 'no-store',
  });
  if (!data) throw new Error(`Signalements indisponibles (HTTP ${response.status})`);
  return data;
}
