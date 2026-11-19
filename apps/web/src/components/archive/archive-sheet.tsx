import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface ArchiveField {
  label: string;
  /** Valeur affichée. Absente : ligne vierge, comme sur un formulaire non rempli. */
  value?: ReactNode;
  /** Occupe une demi-largeur (deux champs côte à côte sur grand écran). */
  half?: boolean;
}

interface ArchiveSheetProps {
  /** En-tête de la fiche, à la manière de l'en-tête imprimé d'un sujet. */
  institution: string;
  fields: ArchiveField[];
  /** Titre du sujet ; absent : lignes vierges. */
  title?: ReactNode;
  /**
   * Fiche vierge purement illustrative : elle est présentée comme une image
   * décrite par ce texte, et son contenu est masqué aux technologies d'assistance.
   */
  illustrationLabel?: string;
  className?: string;
}

function BlankLine({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block h-[1.15em] border-b border-trait', className)} />;
}

/**
 * Fiche d'archive : l'élément signature du design. Elle reprend l'en-tête
 * des sujets d'examen imprimés (double filet, champs alignés) et sert de
 * support à chaque document de la bibliothèque.
 */
export function ArchiveSheet({ institution, fields, title, illustrationLabel, className }: ArchiveSheetProps) {
  const isIllustration = illustrationLabel !== undefined;
  return (
    <figure
      role={isIllustration ? 'img' : undefined}
      aria-label={illustrationLabel}
      className={cn(
        'relative rounded-fiche border-t-[5px] border-double border-encre bg-papier px-6 pt-5 pb-6 shadow-fiche',
        className,
      )}
    >
      {/* Encoche : le seul emploi de la couleur aube sur la fiche. */}
      <span aria-hidden className="absolute -top-[5px] right-6 h-3 w-8 bg-aube" />
      <div aria-hidden={isIllustration || undefined}>
        <p className="font-serif text-titre-4 font-semibold text-encre">{institution}</p>
        <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-trait pt-4 text-petit">
          {fields.map((field) => (
            <div
              key={field.label}
              className={cn('flex min-w-0 items-baseline gap-2', field.half ? 'col-span-1' : 'col-span-2')}
            >
              <dt className="shrink-0 text-texte-doux">{field.label}</dt>
              <dd className="min-w-0 flex-1 font-serif text-corps text-texte">
                {field.value ?? <BlankLine />}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 border-t border-trait pt-4">
          {title ? (
            <div className="font-serif text-titre-4 font-semibold text-texte">{title}</div>
          ) : (
            <div className="space-y-3">
              <BlankLine className="w-11/12" />
              <BlankLine className="w-2/3" />
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
