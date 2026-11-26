'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { browserApi, readApiError } from '@/lib/api/browser';
import type { Report, ReportStatus } from '@/lib/documents';

/** Changer l'état d'un signalement, avec une note facultative pour l'historique. */
export function ReportActions({ report }: { report: Report }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<ReportStatus>();
  const [error, setError] = useState<string>();

  async function update(status: ReportStatus) {
    setPending(status);
    setError(undefined);
    try {
      const { error: apiError } = await browserApi.PATCH('/api/admin/reports/{id}', {
        params: { path: { id: report.id } },
        body: { status, resolutionNote: note.trim() || undefined },
      });
      if (apiError) setError(readApiError(apiError).message);
      else router.refresh();
    } catch (cause) {
      setError(readApiError(cause).message);
    } finally {
      setPending(undefined);
    }
  }

  if (report.status === 'RESOLVED' || report.status === 'DISMISSED') {
    return (
      <Button variant="discret" size="compact" disabled={pending !== undefined} onClick={() => update('OPEN')}>
        Rouvrir
      </Button>
    );
  }

  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-petit font-semibold text-texte">
        Note de traitement (facultatif)
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
          className="h-9 rounded-doux border border-trait bg-papier px-2 font-normal"
        />
      </label>
      {error && (
        <p role="alert" className="text-petit font-semibold text-erreur">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {report.status === 'OPEN' && (
          <Button variant="secondaire" size="compact" disabled={pending !== undefined} onClick={() => update('IN_PROGRESS')}>
            Prendre en charge
          </Button>
        )}
        <Button size="compact" disabled={pending !== undefined} onClick={() => update('RESOLVED')}>
          Marquer comme résolu
        </Button>
        <Button variant="discret" size="compact" disabled={pending !== undefined} onClick={() => update('DISMISSED')}>
          Écarter
        </Button>
      </div>
    </div>
  );
}
