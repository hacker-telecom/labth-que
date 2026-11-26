'use client';

import { Archive, ArchiveRestore, Pencil, Power, PowerOff, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ActionsMenu, type MenuAction } from '@/components/ui/menu';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { updateEntity } from './api';
import { ImpactDialog } from './impact-dialog';
import { type Entity, entityNoun, type ItemState } from './types';
import { useStructureMutation } from './use-structure-mutation';

export function StateBadge({ state, feminine }: { state: ItemState; feminine: boolean }) {
  if (state.archivedAt) {
    return (
      <span className="inline-flex items-center gap-1 rounded-doux border border-trait px-1.5 py-0.5 text-petit text-texte-doux">
        <Archive aria-hidden className="size-3.5" />
        {feminine ? 'Archivée' : 'Archivé'}
      </span>
    );
  }
  if (!state.isActive) {
    return (
      <span className="rounded-doux border border-dashed border-texte-doux px-1.5 py-0.5 text-petit text-texte-doux">
        {feminine ? 'Désactivée' : 'Désactivé'}
      </span>
    );
  }
  return null;
}

interface ItemRowProps {
  entity: Exclude<Entity, 'offerings'>;
  id: string;
  name: string;
  state: ItemState;
  /** Détails affichés sous le nom (code, établissement…). */
  meta?: ReactNode;
  onEdit: () => void;
  /** Action supplémentaire (ex. « Ajouter une filière »). */
  extraActions?: MenuAction[];
  className?: string;
}

/**
 * Ligne d'un élément de la structure : nom, état, et toutes les actions
 * (modifier, désactiver/réactiver, archiver/restaurer, supprimer avec
 * analyse d'impact).
 */
export function ItemRow({ entity, id, name, state, meta, onEdit, extraActions = [], className }: ItemRowProps) {
  const mutate = useStructureMutation();
  const [deleting, setDeleting] = useState(false);
  const noun = entityNoun[entity];
  const e = noun.feminine ? 'e' : '';
  const archived = state.archivedAt !== null;

  const actions: MenuAction[] = [
    ...extraActions,
    { label: 'Modifier', icon: <Pencil aria-hidden />, onSelect: onEdit },
  ];
  if (!archived) {
    actions.push(
      state.isActive
        ? {
            label: 'Désactiver',
            icon: <PowerOff aria-hidden />,
            onSelect: () =>
              void mutate(
                () => updateEntity[entity](id, { isActive: false }),
                `${noun.label} « ${name} » désactivé${e} : ${noun.feminine ? 'elle' : 'il'} n’apparaît plus sur le site.`,
              ),
          }
        : {
            label: 'Réactiver',
            icon: <Power aria-hidden />,
            onSelect: () =>
              void mutate(
                () => updateEntity[entity](id, { isActive: true }),
                `${noun.label} « ${name} » réactivé${e}.`,
              ),
          },
      {
        label: 'Archiver',
        icon: <Archive aria-hidden />,
        onSelect: () =>
          void mutate(
            () => browserApi.POST('/api/admin/academic/{entity}/{id}/archive', { params: { path: { entity, id } } }),
            `${noun.label} « ${name} » archivé${e}.`,
          ),
      },
    );
  } else {
    actions.push({
      label: 'Restaurer',
      icon: <ArchiveRestore aria-hidden />,
      onSelect: () =>
        void mutate(
          () => browserApi.POST('/api/admin/academic/{entity}/{id}/restore', { params: { path: { entity, id } } }),
          `${noun.label} « ${name} » restauré${e}.`,
        ),
    });
  }
  actions.push({ label: 'Supprimer…', icon: <Trash2 aria-hidden />, danger: true, onSelect: () => setDeleting(true) });

  return (
    <div className={cn('flex items-center justify-between gap-3 py-3', className)}>
      <div className="min-w-0">
        <p className={cn('flex flex-wrap items-center gap-2 font-semibold', archived || !state.isActive ? 'text-texte-doux' : 'text-texte')}>
          <span className="min-w-0 break-words">{name}</span>
          <StateBadge state={state} feminine={noun.feminine} />
        </p>
        {meta && <div className="mt-0.5 text-petit text-texte-doux">{meta}</div>}
      </div>
      <ActionsMenu label={`Actions pour ${noun.the} ${name}`} actions={actions} />
      {deleting && <ImpactDialog open onOpenChange={setDeleting} entity={entity} id={id} name={name} archived={archived} />}
    </div>
  );
}
