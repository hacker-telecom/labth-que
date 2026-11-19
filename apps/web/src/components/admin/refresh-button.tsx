'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

/** Relance le rendu serveur de la page pour obtenir des données fraîches. */
export function RefreshButton({ label = 'Actualiser' }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondaire"
      size="compact"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      aria-live="polite"
    >
      <RefreshCw aria-hidden className={cn(pending && 'animate-spin')} />
      {pending ? 'Actualisation…' : label}
    </Button>
  );
}
