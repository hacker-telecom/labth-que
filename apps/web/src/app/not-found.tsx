import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/layout/site-header';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page introuvable' };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-6xl flex-1 px-5 py-20 sm:px-8">
        <p className="font-serif text-titre-3 text-texte-doux">Erreur 404</p>
        <h1 className="mt-2 text-titre-1 font-semibold">Cette page n’existe pas.</h1>
        <p className="mt-4 max-w-[56ch] text-texte">
          Le lien est peut-être incomplet, ou la page a été déplacée. Repartez de l’accueil.
        </p>
        <Button asChild className="mt-8">
          <Link href="/">Revenir à l’accueil</Link>
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}
