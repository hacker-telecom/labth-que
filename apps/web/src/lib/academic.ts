import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { serverApi } from './api/server';

/** Étiquette de cache de la structure universitaire publique (voir app/admin/actions.ts). */
export const ACADEMIC_CACHE_TAG = 'academic-structure';

/**
 * Établissements et filières visibles, partagés entre tous les visiteurs.
 * Mis en cache à l'exécution (jamais au build : appeler après `connection()`),
 * invalidé immédiatement quand l'administration modifie la structure.
 */
export async function getAcademicTree() {
  'use cache';
  cacheTag(ACADEMIC_CACHE_TAG);
  cacheLife('hours');
  const { data, response } = await serverApi.GET('/api/academic/tree');
  if (!data) throw new Error(`Structure indisponible (HTTP ${response.status})`);
  return data;
}

/** Une filière (niveaux, semestres, matières), ou null si elle n'est pas publique. */
export async function getPublicProgram(facultySlug: string, programSlug: string) {
  'use cache';
  cacheTag(ACADEMIC_CACHE_TAG);
  cacheLife('hours');
  const { data, response } = await serverApi.GET('/api/academic/programs/{facultySlug}/{programSlug}', {
    params: { path: { facultySlug, programSlug } },
  });
  if (response.status === 404 || response.status === 400) return null;
  if (!data) throw new Error(`Filière indisponible (HTTP ${response.status})`);
  return data;
}

export const facultyKindLabel = {
  FACULTE: 'Faculté',
  ECOLE: 'École',
  INSTITUT: 'Institut',
} as const;
