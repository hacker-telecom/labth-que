import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { cn } from '@/lib/cn';

const controlClass =
  'block w-full rounded-doux border border-trait bg-papier px-3 text-corps text-texte placeholder:text-texte-doux/70 hover:border-texte-doux focus-visible:border-encre aria-[invalid=true]:border-erreur';

interface FieldProps {
  label: string;
  /** Aide affichée sous le champ. */
  hint?: string;
  error?: string;
  optional?: boolean;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}

/**
 * Champ de formulaire accessible : libellé associé, aide et erreur reliées
 * au contrôle (aria-describedby), état invalide annoncé (aria-invalid).
 */
export function Field({ label, hint, error, optional, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-aide` : undefined;
  const errorId = error ? `${id}-erreur` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-petit font-semibold text-texte">
        {label}
        {optional && <span className="font-normal text-texte-doux"> (facultatif)</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && (
        <p id={hintId} className="text-petit text-texte-doux">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-petit font-semibold text-erreur">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClass, 'h-11', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClass, 'min-h-24 py-2', className)} {...props} />;
}

/** Liste déroulante native : la plus fiable sur mobile et avec les lecteurs d'écran. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(controlClass, 'h-11 pr-8', className)} {...props} />;
}

/** Message d'erreur général d'un formulaire, annoncé aux lecteurs d'écran. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-doux bg-erreur-fond px-4 py-3 text-petit font-semibold text-erreur">
      {message}
    </p>
  );
}
