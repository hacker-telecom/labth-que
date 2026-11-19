'use client';

import './globals.css';
import { ErrorPanel } from '@/components/layout/error-panel';

/** Dernier recours : remplace la mise en page racine si elle-même échoue. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="fr">
      <body className="bg-papier">
        <main className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <ErrorPanel error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
