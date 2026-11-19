'use client';

import { ErrorPanel } from '@/components/layout/error-panel';

export default function PublicError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
      <ErrorPanel error={error} retry={retry} />
    </div>
  );
}
