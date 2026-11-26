import { Search } from 'lucide-react';
import Link from 'next/link';

export function Logotype({ className }: { className?: string }) {
  return (
    <span className={className}>
      <span className="font-serif font-semibold tracking-tight">Aube Nouvelle</span>{' '}
      <span className="font-serif font-normal">Archives</span>
    </span>
  );
}

/** Marque : la fiche d'archive en miniature (double filet, encoche, lignes). */
export function ArchiveMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 28" aria-hidden className={className}>
      <rect x="0.75" y="5.75" width="22.5" height="21.5" rx="0.5" fill="#ffffff" stroke="#d6deeb" strokeWidth="1.5" />
      <rect x="0" y="0" width="24" height="2" fill="#102a5c" />
      <rect x="0" y="4" width="24" height="2" fill="#102a5c" />
      <rect x="15" y="0" width="6" height="6" fill="#e8a33d" />
      <rect x="4.5" y="11" width="15" height="1.5" fill="#102a5c" opacity="0.55" />
      <rect x="4.5" y="15.5" width="15" height="1.5" fill="#102a5c" opacity="0.3" />
      <rect x="4.5" y="20" width="9" height="1.5" fill="#102a5c" opacity="0.3" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-trait bg-papier">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-3 text-titre-4 text-encre no-underline"
          aria-label="Aube Nouvelle Archives, accueil"
        >
          <ArchiveMark className="h-7 w-6 shrink-0" />
          <Logotype className="hidden sm:inline" />
          <span className="font-serif font-semibold sm:hidden">Archives</span>
        </Link>
        <nav aria-label="Principale">
          <Link
            href="/recherche"
            className="inline-flex h-10 items-center gap-2 rounded-doux px-3 font-semibold text-encre no-underline hover:bg-brume [&_svg]:size-4"
          >
            <Search aria-hidden />
            Rechercher un sujet
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="surface-nuit bg-nuit text-papier">
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 text-petit sm:grid-cols-2 sm:px-8">
        <div>
          <Logotype className="text-titre-4" />
          <p className="mt-2 max-w-[42ch] text-[#c3cde0]">
            Bibliothèque numérique des sujets et corrigés de l’Université Aube Nouvelle, Burkina Faso.
          </p>
        </div>
        <p className="text-[#c3cde0] sm:text-right sm:self-end">
          La consultation est libre. Les contributions sont vérifiées avant publication.
        </p>
      </div>
    </footer>
  );
}
