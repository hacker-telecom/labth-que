import { BadgeCheck, Bot, Landmark, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Catégories de corrigés, identiques à l'énumération `correction_category` de la base. */
export type CorrectionCategory = 'OFFICIELLE' | 'VALIDEE_ENSEIGNANT' | 'COMMUNAUTAIRE' | 'IA';

export const correctionCategories: Record<
  CorrectionCategory,
  { label: string; description: string; icon: ReactNode; className: string }
> = {
  OFFICIELLE: {
    label: 'Correction officielle',
    description: 'Fournie par l’enseignant ou l’administration qui a organisé l’épreuve.',
    icon: <Landmark aria-hidden />,
    className: 'border-encre bg-encre text-papier',
  },
  VALIDEE_ENSEIGNANT: {
    label: 'Validée par un enseignant',
    description: 'Rédigée par un contributeur, puis relue et approuvée par un enseignant vérifié.',
    icon: <BadgeCheck aria-hidden />,
    className: 'border-succes bg-succes-fond text-succes',
  },
  COMMUNAUTAIRE: {
    label: 'Correction communautaire, non vérifiée',
    description: 'Proposée par un étudiant et modérée, mais non relue par un enseignant.',
    icon: <Users aria-hidden />,
    className: 'border-dashed border-texte-doux bg-papier text-texte-doux',
  },
  IA: {
    label: 'Proposée par une IA',
    description: 'Générée automatiquement à titre d’aide. Elle peut contenir des erreurs et n’est jamais officielle.',
    icon: <Bot aria-hidden />,
    className: 'border-dashed border-attention bg-attention-fond text-attention',
  },
};

/** Marque d'origine d'un corrigé. Le libellé complet est toujours affiché, jamais la couleur seule. */
export function CorrectionBadge({ category, className }: { category: CorrectionCategory; className?: string }) {
  const meta = correctionCategories[category];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-doux border px-2 py-0.5 text-petit font-semibold [&_svg]:size-4',
        meta.className,
        className,
      )}
    >
      {meta.icon}
      {meta.label}
    </span>
  );
}
