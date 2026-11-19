import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-doux font-sans font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        principal: 'bg-encre text-papier hover:bg-encre-fonce',
        secondaire: 'border border-trait bg-papier text-encre hover:border-encre',
        discret: 'text-encre hover:bg-brume',
        // Sur fond nuit (administration).
        nuit: 'border border-nuit-clair text-papier hover:bg-nuit-clair',
      },
      size: {
        normal: 'h-11 px-5 text-corps',
        compact: 'h-9 px-3 text-petit',
      },
    },
    defaultVariants: { variant: 'principal', size: 'normal' },
  },
);

export interface ButtonProps
  extends ComponentProps<'button'>,
    VariantProps<typeof buttonVariants> {
  /** Rend l'enfant (ex. un lien) avec l'apparence d'un bouton. */
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Component = asChild ? Slot.Root : 'button';
  return (
    <Component
      className={cn(buttonVariants({ variant, size }), className)}
      // Un <button> sans type soumet le formulaire parent : on l'explicite.
      type={asChild ? undefined : (type ?? 'button')}
      {...props}
    />
  );
}
