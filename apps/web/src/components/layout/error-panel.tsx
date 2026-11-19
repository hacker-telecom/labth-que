'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Contenu commun des pages d'erreur. Next.js ne transmet au navigateur qu'un
 * condensé (`digest`) de l'erreur serveur, jamais son message : c'est cette
 * référence qu'on affiche, pour la retrouver dans les journaux.
 */
export function ErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error && typeof error === 'object' && 'digest' in error ? String((error as { digest: unknown }).digest) : undefined;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="max-w-[60ch]">
      <h1 className="text-titre-2 font-semibold">Cette page n’a pas pu s’afficher.</h1>
      <p className="mt-4 text-texte">
        Un problème est survenu pendant le chargement. Réessayez ; si le problème persiste, signalez-le à l’administration
        {digest ? ' en indiquant la référence ci-dessous' : ''}.
      </p>
      {digest && (
        <p className="mt-3 text-petit text-texte-doux">
          Référence : <code className="select-all">{digest}</code>
        </p>
      )}
      <Button className="mt-8" onClick={() => retry()}>
        Réessayer
      </Button>
    </div>
  );
}
