'use client';

import { Building2, FileText, Flag, LayoutDashboard } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Entrées de navigation de l'administration. Une entrée n'apparaît que si
 * son module existe ET si l'utilisateur a la permission correspondante.
 */
const items: { href: string; label: string; icon: ReactNode; permission?: string }[] = [
  { href: '/admin', label: 'Tableau de bord', icon: <LayoutDashboard aria-hidden /> },
  { href: '/admin/documents', label: 'Sujets', icon: <FileText aria-hidden />, permission: 'documents.manage' },
  { href: '/admin/signalements', label: 'Signalements', icon: <Flag aria-hidden />, permission: 'reports.handle' },
  { href: '/admin/structure', label: 'Structure universitaire', icon: <Building2 aria-hidden />, permission: 'academic.manage' },
];

export function AdminNav({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const visible = items.filter((item) => !item.permission || permissions.includes(item.permission));
  return (
    <nav aria-label="Administration">
      <ul className="flex gap-1 overflow-x-auto lg:flex-col">
        {visible.map((item) => {
          const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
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
