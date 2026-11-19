import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge doit connaître l'échelle typographique du thème pour ne pas
// confondre `text-titre-2` (taille) avec une couleur de texte.
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        { text: ['petit', 'corps', 'intro', 'titre-4', 'titre-3', 'titre-2', 'titre-1', 'affiche'] },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
