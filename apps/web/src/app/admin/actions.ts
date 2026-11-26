'use server';

import { updateTag } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { ACADEMIC_CACHE_TAG } from '@/lib/academic';

/**
 * Appelée par l'administration après chaque modification de la structure :
 * les menus publics affichent aussitôt la nouvelle version.
 * Réservée aux comptes autorisés (une action serveur est un point d'entrée public).
 */
export async function refreshAcademicStructure(): Promise<void> {
  const user = await getCurrentUser();
  if (!user?.permissions.includes('academic.manage')) {
    throw new Error('Action réservée à l’administration de la structure.');
  }
  updateTag(ACADEMIC_CACHE_TAG);
}
