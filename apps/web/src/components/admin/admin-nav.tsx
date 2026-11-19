'use client';

import { LayoutDashboard } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Entrées de navigation de l'administration. Une entrée n'apparaît ici que
 * lorsque son module est réellement disponible : pas de lien vers une page vide.
 */
const items: { href: string; label: string; icon: ReactNode }[] = [
  { href: '/admin', label: 'Tableau de bord', icon: <LayoutDashboard aria-hidden /> },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Administration">
      <ul className="flex gap-1 overflow-x-auto lg:flex-col">
        {items.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-doux border-l-2 px-3 py-2 text-petit font-semibold whitespace-nowrap no-underline [&_svg]:size-4',
                  active
                    ? 'border-aube bg-nuit-clair text-papier'
                    : 'border-transparent text-[#c3cde0] hover:bg-nuit-clair hover:text-papier',
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
