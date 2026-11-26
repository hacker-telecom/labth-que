'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/form';
import { browserApi, fieldErrors, readApiError } from '@/lib/api/browser';
import { safeNextPath } from '@/lib/paths';

export function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get('suivant'));
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    setErrors({});
    try {
      const { error: apiError } = await browserApi.POST('/api/auth/login', {
        body: { email: String(form.get('email') ?? ''), password: String(form.get('password') ?? '') },
      });
      if (apiError) {
        const body = readApiError(apiError);
        const byField = fieldErrors(body);
        setErrors(byField);
        if (Object.keys(byField).length === 0) setError(body.message);
        return;
      }
      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(readApiError(cause).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormError message={error} />
      <Field label="Adresse électronique" error={errors.email}>
        {(props) => (
          <Input {...props} name="email" type="email" autoComplete="username" inputMode="email" required />
        )}
      </Field>
      <Field label="Mot de passe" error={errors.password}>
        {(props) => (
          <div className="relative">
            <Input
              {...props}
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              className="pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-texte-doux hover:text-encre"
            >
              {showPassword ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
            </button>
          </div>
        )}
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'Connexion…' : 'Se connecter'}
      </Button>
    </form>
  );
}
