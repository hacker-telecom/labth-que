'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form';
import { browserApi, readApiError } from '@/lib/api/browser';
import { type Entity, entityNoun, type Impact } from './types';
import { useStructureMutation } from './use-structure-mutation';

const countLabels: Record<keyof Impact['counts'], [string, string]> = {
  programs: ['filière', 'filières'],
  semesters: ['semestre', 'semestres'],
  offerings: ['rattachement de matière', 'rattachements de matières'],
  documents: ['sujet concerné', 'sujets concernés'],
  orphanedDocuments: ['sujet qui ne serait plus classé', 'sujets qui ne seraient plus classés'],
};

interface ImpactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entity: Entity;
  id: string;
  name: string;
  archived: boolean;
}

/**
 * Suppression contrôlée : l'analyse d'impact de l'API est montrée AVANT
 * toute confirmation. Si la suppression ferait perdre le classement de
 * sujets, seule l'archive est proposée.
 */
export function ImpactDialog({ open, onOpenChange, entity, id, name, archived }: ImpactDialogProps) {
  const mutate = useStructureMutation();
  const [impact, setImpact] = useState<Impact>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const noun = entityNoun[entity];

  // Le dialogue est monté à l'ouverture (voir ItemRow) : l'état part toujours de zéro.
  useEffect(() => {
    if (!open) return;
    browserApi
      .GET('/api/admin/academic/{entity}/{id}/impact', { params: { path: { entity, id } } })
      .then(({ data, error: apiError }) => (data ? setImpact(data) : setError(readApiError(apiError).message)))
      .catch((cause) => setError(readApiError(cause).message));
  }, [open, entity, id]);

  async function run(action: 'delete' | 'archive') {
    setPending(true);
    const apiError =
      action === 'delete'
        ? await mutate(
            () => browserApi.DELETE('/api/admin/academic/{entity}/{id}', { params: { path: { entity, id } } }),
            `${noun.label} « ${name} » ${noun.feminine ? 'supprimée' : 'supprimé'}.`,
          )
        : await mutate(
            () => browserApi.POST('/api/admin/academic/{entity}/{id}/archive', { params: { path: { entity, id } } }),
            `${noun.label} « ${name} » ${noun.feminine ? 'archivée' : 'archivé'}.`,
          );
    setPending(false);
    if (apiError) setError(apiError.message);
    else onOpenChange(false);
  }

  const counts = impact
    ? (Object.entries(impact.counts) as [keyof Impact['counts'], number | undefined][]).filter(
        ([key, value]) => value !== undefined && (value > 0 || key === 'documents'),
      )
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Supprimer ${noun.the} « ${name} » ?`}>
      <div className="grid gap-5">
        <FormError message={error} />
        {!impact && !error && (
          <p aria-busy="true" className="text-texte-doux">
            Analyse des conséquences…
          </p>
        )}
        {impact && (
          <>
            <ul className="grid gap-1 border-y border-trait py-3 text-texte">
              {counts.map(([key, value]) => (
                <li key={key} className="flex justify-between gap-4">
                  <span>{value === 1 ? countLabels[key][0] : countLabels[key][1]}</span>
                  <span className="font-semibold tabular-nums">{value}</span>
                </li>
              ))}
            </ul>
            {impact.canDelete ? (
              <div className="grid gap-2 text-texte">
                {impact.consequences.map((c) => (
                  <p key={c}>{c}</p>
                ))}
                <p>La suppression est définitive. Elle sera inscrite au journal d’activité.</p>
              </div>
            ) : (
              <p className="flex gap-3 rounded-doux bg-attention-fond px-4 py-3 text-attention">
                <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
                <span>{impact.blockingReason}</span>
              </p>
            )}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondaire" onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
              {!archived && (
                <Button variant={impact.canDelete ? 'secondaire' : 'principal'} disabled={pending} onClick={() => run('archive')}>
                  Archiver plutôt
                </Button>
              )}
              {impact.canDelete && (
                <Button className="bg-erreur hover:bg-[#8f1c13]" disabled={pending} onClick={() => run('delete')}>
                  Supprimer définitivement
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
