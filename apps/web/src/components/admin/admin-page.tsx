import type { ReactNode } from 'react';
import { requireAdmin } from '@/lib/auth';

/**
 * Enveloppe de chaque page d'administration : connexion exigée, permission
 * vérifiée. À placer dans un <Suspense> (la session est lue à la requête).
 */
export async function AdminPage({
  path,
  permission,
  children,
}: {
  path: string;
  permission?: string;
  children: ReactNode;
}) {
  const { allowed } = await requireAdmin(path, permission);
  if (!allowed) {
    return (
      <div className="max-w-[60ch]">
        <h1 className="text-titre-2 font-semibold">Accès refusé</h1>
        <p className="mt-4 text-texte">
          Votre compte n’a pas les droits nécessaires pour cette page. Si vous pensez qu’il devrait les avoir, adressez-vous
          à un administrateur de la bibliothèque.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
