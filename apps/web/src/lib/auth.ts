import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { userApi } from './api/server';
import type { paths } from './api/schema';

export type Me = paths['/api/auth/me']['get']['responses'][200]['content']['application/json'];

/**
 * Utilisateur connecté, ou null. Lu à chaque requête (jamais mis en cache
 * entre requêtes) ; `cache` évite de rappeler l'API plusieurs fois pendant
 * le rendu d'une même page.
 */
export const getCurrentUser = cache(async (): Promise<Me | null> => {
  const api = await userApi();
  const { data, response } = await api.GET('/api/auth/me', { cache: 'no-store' });
  if (response.status === 401) return null;
  if (!data) throw new Error(`Session illisible (HTTP ${response.status})`);
  return data;
});

/** Permissions qui donnent accès à l'espace d'administration. */
export const ADMIN_PERMISSIONS = [
  'academic.manage',
  'documents.manage',
  'reports.handle',
  'submissions.review',
  'users.manage',
  'stats.read',
];

export interface AdminAccess {
  user: Me | null;
  allowed: boolean;
}

/**
 * Accès à l'administration. Sans session : redirection vers la connexion.
 * Le contrôle qui fait foi reste celui de l'API, à chaque requête.
 */
export async function requireAdmin(nextPath: string, permission?: string): Promise<AdminAccess> {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?suivant=${encodeURIComponent(nextPath)}`);
  const allowed = permission
    ? user.permissions.includes(permission)
    : user.permissions.some((p) => ADMIN_PERMISSIONS.includes(p));
  return { user, allowed };
}

export type StructureSnapshot = Awaited<ReturnType<typeof getStructureSnapshot>>;

export async function getStructureSnapshot() {
  const api = await userApi();
  const { data, error, response } = await api.GET('/api/admin/academic/structure', { cache: 'no-store' });
  if (!data) throw new Error(`Structure illisible (HTTP ${response.status}) : ${JSON.stringify(error)}`);
  return data;
}
