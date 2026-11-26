import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Connexion',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 sm:px-8 md:grid-cols-[1fr_minmax(0,26rem)] md:py-20">
      <div className="max-w-[46ch]">
        <h1 className="text-titre-1 font-semibold">Connexion</h1>
        <p className="mt-4 text-intro text-texte">
          Réservée pour l’instant à l’administration de la bibliothèque. La consultation des sujets ne demande pas de
          compte.
        </p>
      </div>
      <div className="rounded-fiche border-t-[5px] border-double border-encre bg-papier p-6 shadow-fiche">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
