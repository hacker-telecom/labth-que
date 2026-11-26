'use client';

import { X } from 'lucide-react';
import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Fenêtre modale (Radix) : focus piégé, fermeture par Échap, titre annoncé.
 * Sur mobile, elle occupe le bas de l'écran pour rester à portée du pouce.
 */
export function Dialog({ open, onOpenChange, title, description, children, className }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-nuit/50" />
        <RadixDialog.Content
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-doux border-t-[5px] border-double border-encre bg-papier p-6 shadow-fiche',
            'sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-fiche',
            className,
          )}
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <RadixDialog.Title className="font-serif text-titre-4 font-semibold text-encre">{title}</RadixDialog.Title>
            <RadixDialog.Close
              className="-m-1 rounded-doux p-1 text-texte-doux hover:bg-brume hover:text-texte"
              aria-label="Fermer"
            >
              <X aria-hidden className="size-5" />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="mb-4 text-texte">{description}</RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          )}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
