'use client';

import { Flag } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Select, Textarea } from '@/components/ui/form';
import { browserApi, readApiError } from '@/lib/api/browser';
import { type ReportReason, reportReasonLabel } from '@/lib/documents';

const reasons = Object.keys(reportReasonLabel).filter((r) => r !== 'CORRIGE_FAUX') as ReportReason[];

/** Signaler une erreur sur un sujet, sans compte. Le signalement est traité par l'administration. */
export function ReportButton({ documentId }: { documentId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      const { error: apiError } = await browserApi.POST('/api/documents/{id}/reports', {
        params: { path: { id: documentId } },
        body: {
          reason: String(form.get('reason')) as ReportReason,
          message: String(form.get('message') ?? '').trim() || undefined,
        },
      });
      if (apiError) {
        setError(readApiError(apiError).message);
        return;
      }
      setSent(true);
    } catch (cause) {
      setError(readApiError(cause).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="discret" size="compact" onClick={() => setOpen(true)}>
        <Flag aria-hidden />
        Signaler un problème
      </Button>
      {open && (
        <Dialog
          open
          onOpenChange={(value) => {
            setOpen(value);
            if (!value) setSent(false);
          }}
          title="Signaler un problème"
          description={sent ? undefined : 'Votre signalement est transmis à l’administration de la bibliothèque. Aucun compte n’est nécessaire.'}
        >
          {sent ? (
            <div className="grid gap-5">
              <output className="block rounded-doux bg-succes-fond px-4 py-3 font-semibold text-succes">
                Merci, votre signalement a été envoyé.
              </output>
              <Button variant="secondaire" onClick={() => setOpen(false)}>
                Fermer
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="grid gap-5">
              <FormError message={error} />
              <Field label="Problème constaté">
                {(props) => (
                  <Select {...props} name="reason" required defaultValue="ERREUR_METADONNEES">
                    {reasons.map((reason) => (
                      <option key={reason} value={reason}>
                        {reportReasonLabel[reason]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Précisions" optional hint="Par exemple : « l’épreuve date de 2023-2024, pas de 2024-2025 ».">
                {(props) => <Textarea {...props} name="message" maxLength={2000} />}
              </Field>
              <Button type="submit" disabled={pending}>
                {pending ? 'Envoi…' : 'Envoyer le signalement'}
              </Button>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
