'use client';

import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface MenuAction {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  danger?: boolean;
}

/** Menu d'actions d'une ligne (Radix : navigation au clavier, focus géré). */
export function ActionsMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={label}
        className="rounded-doux p-2 text-texte-doux hover:bg-brume hover:text-encre data-[state=open]:bg-brume"
      >
        <MoreHorizontal aria-hidden className="size-5" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-48 rounded-doux border border-trait bg-papier p-1 shadow-fiche"
        >
          {actions.map((action) => (
            <DropdownMenu.Item
              key={action.label}
              onSelect={action.onSelect}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-doux px-3 py-2 text-petit outline-none select-none data-[highlighted]:bg-brume [&_svg]:size-4',
                action.danger ? 'text-erreur' : 'text-texte',
              )}
            >
              {action.icon}
              {action.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
