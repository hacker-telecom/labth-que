'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext } from 'react';
import { refreshAcademicStructure } from '@/app/admin/actions';
import { type ApiErrorBody, readApiError } from '@/lib/api/browser';

/** Annonce le résultat d'une action (zone aria-live du gestionnaire). */
export const AnnounceContext = createContext<(message: string) => void>(() => {});

/**
 * Exécute une modification de la structure, puis rafraîchit l'écran et les
 * menus publics. Renvoie l'erreur de l'API, ou undefined en cas de succès.
 */
export function useStructureMutation() {
  const router = useRouter();
  const announce = useContext(AnnounceContext);

  return useCallback(
    async (
      call: () => Promise<{ error?: unknown; response: Response }>,
      successMessage: string,
    ): Promise<ApiErrorBody | undefined> => {
      try {
        const { error, response } = await call();
        if (error || !response.ok) return readApiError(error);
      } catch (cause) {
        return readApiError(cause);
      }
      try {
        await refreshAcademicStructure();
      } catch {
        // Les menus publics se mettront à jour à l'expiration du cache.
      }
      router.refresh();
      announce(successMessage);
      return undefined;
    },
    [router, announce],
  );
}
