import { CircleAlert, CircleCheck, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type StatusTone = 'succes' | 'erreur' | 'inconnu';

const tones: Record<StatusTone, { className: string; icon: ReactNode }> = {
  succes: { className: 'bg-succes-fond text-succes', icon: <CircleCheck aria-hidden /> },
  erreur: { className: 'bg-erreur-fond text-erreur', icon: <CircleAlert aria-hidden /> },
  inconnu: { className: 'bg-brume text-texte-doux', icon: <CircleHelp aria-hidden /> },
};

/**
 * Pastille d'état. L'information n'est jamais portée par la couleur seule :
 * une icône et un libellé l'accompagnent toujours.
 */
export function StatusPill({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const { className, icon } = tones[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-doux px-2 py-0.5 text-petit font-semibold [&_svg]:size-4',
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
