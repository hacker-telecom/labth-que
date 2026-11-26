'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/api/browser';

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await browserApi.POST('/api/auth/logout');
        } finally {
          router.replace('/connexion');
          router.refresh();
        }
      }}
      className="flex items-center gap-2 text-petit text-[#c3cde0] underline hover:text-papier disabled:opacity-60"
    >
      <LogOut aria-hidden className="size-4" />
      {pending ? 'Déconnexion…' : 'Se déconnecter'}
    </button>
  );
}
