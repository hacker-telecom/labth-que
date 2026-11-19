import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AdminNav } from '@/components/admin/admin-nav';
import { Logotype } from '@/components/layout/site-header';

export const metadata: Metadata = {
  title: { default: 'Administration', template: '%s | Administration' },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-brume lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#contenu-admin"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-doux focus:bg-encre focus:px-4 focus:py-2 focus:text-papier"
      >
        Aller au contenu
      </a>
      <aside className="surface-nuit bg-nuit px-4 py-4 text-papier lg:min-h-dvh lg:py-6">
        <div className="mb-4 flex items-center justify-between gap-4 lg:mb-8 lg:block">
          <Link href="/admin" className="block text-papier no-underline">
            <Logotype className="text-titre-4" />
            <span className="mt-0.5 block text-petit text-[#c3cde0]">Administration</span>
          </Link>
          <Link href="/" className="text-petit text-[#c3cde0] underline hover:text-papier lg:mt-4 lg:inline-block">
            Voir le site public
          </Link>
        </div>
        <AdminNav />
      </aside>
      <main id="contenu-admin" className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
        {children}
      </main>
    </div>
  );
}
