'use client';

import { Link2, Plus, Unlink } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { ActionsMenu } from '@/components/ui/menu';
import { createEntity, updateEntity } from './api';
import { EntityFormDialog, type FormFieldConfig, type SelectOption } from './entity-form-dialog';
import { ImpactDialog } from './impact-dialog';
import { ItemRow, StateBadge } from './item-row';
import type { Entity, Faculty, ItemState, Level, Program, Semester, Snapshot, Subject } from './types';
import { AnnounceContext, useStructureMutation } from './use-structure-mutation';

const kindLabel = { FACULTE: 'Faculté', ECOLE: 'École', INSTITUT: 'Institut' } as const;

const isVisible = (item: ItemState, showArchived: boolean) => showArchived || item.archivedAt === null;

// ---------------------------------------------------------------------------
// Champs des formulaires

const sortField: FormFieldConfig = {
  name: 'sortOrder',
  label: 'Ordre d’affichage',
  type: 'number',
  optional: true,
  hint: 'Les plus petits nombres s’affichent en premier ; à égalité, ordre alphabétique.',
};
const slugField: FormFieldConfig = {
  name: 'slug',
  label: 'Identifiant dans l’adresse',
  type: 'text',
  hint: 'Apparaît dans l’adresse des pages publiques. Le modifier change ces adresses.',
};

const facultyFields = (edit: boolean): FormFieldConfig[] => [
  {
    name: 'kind',
    label: 'Type',
    type: 'select',
    options: [
      { value: 'FACULTE', label: 'Faculté' },
      { value: 'ECOLE', label: 'École' },
      { value: 'INSTITUT', label: 'Institut' },
    ],
  },
  { name: 'name', label: 'Nom', type: 'text', placeholder: 'ex. Faculté des sciences et techniques' },
  { name: 'shortName', label: 'Sigle', type: 'text', optional: true, hint: 'Forme courte affichée dans les menus.' },
  { name: 'description', label: 'Description', type: 'textarea', optional: true },
  sortField,
  ...(edit ? [slugField] : []),
];

const programFields = (edit: boolean, faculties: SelectOption[]): FormFieldConfig[] => [
  { name: 'facultyId', label: 'Établissement', type: 'select', options: faculties },
  { name: 'name', label: 'Nom de la filière', type: 'text' },
  { name: 'code', label: 'Code', type: 'text', optional: true },
  { name: 'description', label: 'Description', type: 'textarea', optional: true },
  sortField,
  ...(edit ? [slugField] : []),
];

const levelFields: FormFieldConfig[] = [
  { name: 'code', label: 'Code', type: 'text', placeholder: 'ex. L1', hint: 'Lettres, chiffres, points et tirets.' },
  { name: 'label', label: 'Libellé', type: 'text', placeholder: 'ex. Licence 1' },
  { name: 'cycle', label: 'Cycle', type: 'text', optional: true, placeholder: 'ex. Licence' },
  sortField,
];

const semesterFields = (levels: SelectOption[]): FormFieldConfig[] => [
  { name: 'levelId', label: 'Niveau', type: 'select', options: levels },
  { name: 'code', label: 'Code', type: 'text', placeholder: 'ex. S1' },
  { name: 'label', label: 'Libellé', type: 'text', placeholder: 'ex. Semestre 1' },
  sortField,
];

const subjectFields = (edit: boolean): FormFieldConfig[] => [
  { name: 'name', label: 'Nom de la matière', type: 'text' },
  { name: 'code', label: 'Code', type: 'text', optional: true, hint: 'Utile pour distinguer deux matières de même nom.' },
  { name: 'description', label: 'Description', type: 'textarea', optional: true },
  ...(edit ? [slugField] : []),
];

type FormState =
  | { mode: 'create'; entity: Entity; initial?: Record<string, string> }
  | { mode: 'edit'; entity: Exclude<Entity, 'offerings'>; id: string; initial: Record<string, string> };

const toStrings = (row: object, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, (row as Record<string, unknown>)[k] == null ? '' : String((row as Record<string, unknown>)[k])]));

// ---------------------------------------------------------------------------

export function StructureManager({ snapshot }: { snapshot: Snapshot }) {
  const [announcement, setAnnouncement] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [unlink, setUnlink] = useState<{ id: string; name: string } | null>(null);
  const announce = useCallback((message: string) => setAnnouncement(message), []);

  const { faculties, programs, levels, semesters, subjects, offerings } = snapshot;
  const facultyById = useMemo(() => new Map(faculties.map((f) => [f.id, f])), [faculties]);
  const levelById = useMemo(() => new Map(levels.map((l) => [l.id, l])), [levels]);
  const programById = useMemo(() => new Map(programs.map((p) => [p.id, p])), [programs]);
  const semesterById = useMemo(() => new Map(semesters.map((s) => [s.id, s])), [semesters]);

  const facultyOptions: SelectOption[] = faculties
    .filter((f) => !f.archivedAt)
    .map((f) => ({ value: f.id, label: f.name }));
  const levelOptions: SelectOption[] = levels.filter((l) => !l.archivedAt).map((l) => ({ value: l.id, label: `${l.label} (${l.code})` }));
  const programOptions: SelectOption[] = programs
    .filter((p) => !p.archivedAt)
    .map((p) => ({ value: p.id, label: p.name, group: facultyById.get(p.facultyId)?.name }));
  const semesterOptions: SelectOption[] = semesters
    .filter((s) => !s.archivedAt)
    .map((s) => ({ value: s.id, label: `${s.label} (${s.code})`, group: levelById.get(s.levelId)?.label }));

  return (
    <AnnounceContext.Provider value={announce}>
      <output aria-live="polite" className={announcement ? 'mb-6 block rounded-doux bg-succes-fond px-4 py-3 text-succes' : 'sr-only'}>
        {announcement}
      </output>

      <label className="mb-6 flex w-fit items-center gap-2 text-petit text-texte">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 accent-encre" />
        Afficher les éléments archivés
      </label>

      <Tabs.Root defaultValue="etablissements">
        <Tabs.List aria-label="Parties de la structure" className="flex flex-wrap gap-x-1 border-b border-trait">
          {[
            ['etablissements', 'Établissements et filières'],
            ['niveaux', 'Niveaux et semestres'],
            ['matieres', 'Matières'],
          ].map(([value, label]) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-petit font-semibold whitespace-nowrap text-texte-doux hover:text-encre data-[state=active]:border-encre data-[state=active]:text-encre"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        {/* ------------------------------------------------------------- */}
        <Tabs.Content value="etablissements" className="pt-6">
          <SectionHeader
            text="Facultés, écoles et instituts, et les filières qu’ils proposent."
            action={
              <Button onClick={() => setForm({ mode: 'create', entity: 'faculties', initial: { kind: 'FACULTE' } })}>
                <Plus aria-hidden /> Ajouter un établissement
              </Button>
            }
          />
          {faculties.filter((f) => isVisible(f, showArchived)).length === 0 ? (
            <Empty>Aucun établissement. Commencez par ajouter une faculté, une école ou un institut.</Empty>
          ) : (
            <div className="grid gap-4">
              {faculties
                .filter((f) => isVisible(f, showArchived))
                .map((faculty) => {
                  const children = programs.filter((p) => p.facultyId === faculty.id && isVisible(p, showArchived));
                  return (
                    <Block key={faculty.id}>
                      <ItemRow
                        entity="faculties"
                        id={faculty.id}
                        name={faculty.name}
                        state={faculty}
                        meta={[kindLabel[faculty.kind], faculty.shortName].filter(Boolean).join(', ')}
                        onEdit={() =>
                          setForm({ mode: 'edit', entity: 'faculties', id: faculty.id, initial: toStrings(faculty, ['kind', 'name', 'shortName', 'description', 'sortOrder', 'slug']) })
                        }
                        className="border-b border-trait"
                      />
                      {children.length === 0 ? (
                        <p className="py-3 text-petit text-texte-doux">Aucune filière.</p>
                      ) : (
                        <ul className="divide-y divide-trait pl-4">
                          {children.map((program) => (
                            <li key={program.id}>
                              <ItemRow
                                entity="programs"
                                id={program.id}
                                name={program.name}
                                state={program}
                                meta={program.code ?? undefined}
                                onEdit={() =>
                                  setForm({ mode: 'edit', entity: 'programs', id: program.id, initial: toStrings(program, ['facultyId', 'name', 'code', 'description', 'sortOrder', 'slug']) })
                                }
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                      <Button
                        variant="discret"
                        size="compact"
                        className="mt-1"
                        onClick={() => setForm({ mode: 'create', entity: 'programs', initial: { facultyId: faculty.id } })}
                      >
                        <Plus aria-hidden /> Ajouter une filière
                      </Button>
                    </Block>
                  );
                })}
            </div>
          )}
        </Tabs.Content>

        {/* ------------------------------------------------------------- */}
        <Tabs.Content value="niveaux" className="pt-6">
          <SectionHeader
            text="Niveaux d’études communs à toute l’université, et leurs semestres."
            action={
              <Button onClick={() => setForm({ mode: 'create', entity: 'levels' })}>
                <Plus aria-hidden /> Ajouter un niveau
              </Button>
            }
          />
          {levels.filter((l) => isVisible(l, showArchived)).length === 0 ? (
            <Empty>Aucun niveau. Ajoutez par exemple « L1 — Licence 1 », puis ses semestres.</Empty>
          ) : (
            <div className="grid gap-4">
              {levels
                .filter((l) => isVisible(l, showArchived))
                .map((level: Level) => {
                  const children = semesters.filter((s) => s.levelId === level.id && isVisible(s, showArchived));
                  return (
                    <Block key={level.id}>
                      <ItemRow
                        entity="levels"
                        id={level.id}
                        name={level.label}
                        state={level}
                        meta={[level.code, level.cycle].filter(Boolean).join(', ')}
                        onEdit={() => setForm({ mode: 'edit', entity: 'levels', id: level.id, initial: toStrings(level, ['code', 'label', 'cycle', 'sortOrder']) })}
                        className="border-b border-trait"
                      />
                      {children.length === 0 ? (
                        <p className="py-3 text-petit text-texte-doux">Aucun semestre.</p>
                      ) : (
                        <ul className="divide-y divide-trait pl-4">
                          {children.map((semester: Semester) => (
                            <li key={semester.id}>
                              <ItemRow
                                entity="semesters"
                                id={semester.id}
                                name={semester.label}
                                state={semester}
                                meta={semester.code}
                                onEdit={() =>
                                  setForm({ mode: 'edit', entity: 'semesters', id: semester.id, initial: toStrings(semester, ['levelId', 'code', 'label', 'sortOrder']) })
                                }
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                      <Button variant="discret" size="compact" className="mt-1" onClick={() => setForm({ mode: 'create', entity: 'semesters', initial: { levelId: level.id } })}>
                        <Plus aria-hidden /> Ajouter un semestre
                      </Button>
                    </Block>
                  );
                })}
            </div>
          )}
        </Tabs.Content>

        {/* ------------------------------------------------------------- */}
        <Tabs.Content value="matieres" className="pt-6">
          <SectionHeader
            text="Une matière peut être rattachée à plusieurs filières (tronc commun), pour un semestre donné."
            action={
              <Button onClick={() => setForm({ mode: 'create', entity: 'subjects' })}>
                <Plus aria-hidden /> Ajouter une matière
              </Button>
            }
          />
          {subjects.length > 0 && (
            <div className="mb-4 max-w-sm">
              <Input
                type="search"
                aria-label="Filtrer les matières"
                placeholder="Filtrer par nom ou code…"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              />
            </div>
          )}
          <SubjectList
            subjects={subjects.filter(
              (s) =>
                isVisible(s, showArchived) &&
                `${s.name} ${s.code ?? ''}`.toLocaleLowerCase('fr').includes(subjectFilter.trim().toLocaleLowerCase('fr')),
            )}
            offerings={offerings.filter((o) => isVisible(o, showArchived))}
            programById={programById}
            facultyById={facultyById}
            semesterById={semesterById}
            levelById={levelById}
            filtered={subjectFilter.trim() !== ''}
            onEdit={(subject) => setForm({ mode: 'edit', entity: 'subjects', id: subject.id, initial: toStrings(subject, ['name', 'code', 'description', 'slug']) })}
            onLink={(subject) => setForm({ mode: 'create', entity: 'offerings', initial: { subjectId: subject.id } })}
            onUnlink={setUnlink}
          />
        </Tabs.Content>
      </Tabs.Root>

      {form && (
        <StructureForm
          form={form}
          onClose={() => setForm(null)}
          facultyOptions={facultyOptions}
          levelOptions={levelOptions}
          programOptions={programOptions}
          semesterOptions={semesterOptions}
          subjects={subjects}
        />
      )}
      {unlink && (
        <ImpactDialog open onOpenChange={(open) => !open && setUnlink(null)} entity="offerings" id={unlink.id} name={unlink.name} archived={false} />
      )}
    </AnnounceContext.Provider>
  );
}

// ---------------------------------------------------------------------------

function SectionHeader({ text, action }: { text: string; action: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <p className="max-w-[60ch] text-texte-doux">{text}</p>
      {action}
    </div>
  );
}

function Block({ children }: { children: ReactNode }) {
  return <section className="rounded-fiche bg-papier px-5 pb-3 shadow-[0_1px_0_#d6deeb]">{children}</section>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-fiche border border-dashed border-trait bg-papier px-5 py-8 text-center text-texte-doux">{children}</p>;
}

function SubjectList(props: {
  subjects: Subject[];
  offerings: Snapshot['offerings'];
  programById: Map<string, Program>;
  facultyById: Map<string, Faculty>;
  semesterById: Map<string, Semester>;
  levelById: Map<string, Level>;
  filtered: boolean;
  onEdit: (subject: Subject) => void;
  onLink: (subject: Subject) => void;
  onUnlink: (target: { id: string; name: string }) => void;
}) {
  const { subjects, offerings, programById, facultyById, semesterById, levelById } = props;
  if (subjects.length === 0) {
    return <Empty>{props.filtered ? 'Aucune matière ne correspond à ce filtre.' : 'Aucune matière. Ajoutez-en une, puis rattachez-la à une filière.'}</Empty>;
  }
  return (
    <div className="grid gap-4">
      {subjects.map((subject) => {
        const links = offerings.filter((o) => o.subjectId === subject.id);
        return (
          <Block key={subject.id}>
            <ItemRow
              entity="subjects"
              id={subject.id}
              name={subject.name}
              state={subject}
              meta={subject.code ?? undefined}
              onEdit={() => props.onEdit(subject)}
              className="border-b border-trait"
            />
            {links.length === 0 ? (
              <p className="py-3 text-petit text-texte-doux">Rattachée à aucune filière : elle n’apparaît pas encore sur le site.</p>
            ) : (
              <ul className="divide-y divide-trait pl-4">
                {links.map((link) => {
                  const program = programById.get(link.programId);
                  const semester = semesterById.get(link.semesterId);
                  const label = `${program?.name ?? 'Filière supprimée'}, ${semester?.label ?? '?'}`;
                  return (
                    <li key={link.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 text-petit">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-texte">
                          {label}
                          <StateBadge state={link} feminine={false} />
                        </p>
                        <p className="text-texte-doux">
                          {facultyById.get(program?.facultyId ?? '')?.name}
                          {semester ? `, ${levelById.get(semester.levelId)?.label ?? ''}` : ''}
                        </p>
                      </div>
                      <ActionsMenu
                        label={`Actions pour le rattachement ${label}`}
                        actions={[{ label: 'Retirer le rattachement…', icon: <Unlink aria-hidden />, danger: true, onSelect: () => props.onUnlink({ id: link.id, name: label }) }]}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            <Button variant="discret" size="compact" className="mt-1" onClick={() => props.onLink(subject)}>
              <Link2 aria-hidden /> Rattacher à une filière
            </Button>
          </Block>
        );
      })}
    </div>
  );
}

function StructureForm(props: {
  form: FormState;
  onClose: () => void;
  facultyOptions: SelectOption[];
  levelOptions: SelectOption[];
  programOptions: SelectOption[];
  semesterOptions: SelectOption[];
  subjects: Subject[];
}) {
  const { form } = props;
  const mutate = useStructureMutation();
  const edit = form.mode === 'edit';

  const config: Record<Entity, { title: string; fields: FormFieldConfig[]; done: (name: string) => string }> = {
    faculties: { title: edit ? 'Modifier l’établissement' : 'Ajouter un établissement', fields: facultyFields(edit), done: (n) => `Établissement « ${n} » ${edit ? 'modifié' : 'ajouté'}.` },
    programs: { title: edit ? 'Modifier la filière' : 'Ajouter une filière', fields: programFields(edit, props.facultyOptions), done: (n) => `Filière « ${n} » ${edit ? 'modifiée' : 'ajoutée'}.` },
    levels: { title: edit ? 'Modifier le niveau' : 'Ajouter un niveau', fields: levelFields, done: (n) => `Niveau « ${n} » ${edit ? 'modifié' : 'ajouté'}.` },
    semesters: { title: edit ? 'Modifier le semestre' : 'Ajouter un semestre', fields: semesterFields(props.levelOptions), done: (n) => `Semestre « ${n} » ${edit ? 'modifié' : 'ajouté'}.` },
    subjects: { title: edit ? 'Modifier la matière' : 'Ajouter une matière', fields: subjectFields(edit), done: (n) => `Matière « ${n} » ${edit ? 'modifiée' : 'ajoutée'}.` },
    offerings: {
      title: `Rattacher « ${props.subjects.find((s) => s.id === form.initial?.subjectId)?.name ?? 'la matière'} »`,
      fields: [
        { name: 'programId', label: 'Filière', type: 'select', options: props.programOptions },
        { name: 'semesterId', label: 'Semestre', type: 'select', options: props.semesterOptions, hint: 'Semestre où la matière est enseignée dans cette filière.' },
      ],
      done: () => 'Matière rattachée.',
    },
  };
  const { title, fields, done } = config[form.entity];

  const missingPrerequisite =
    form.entity === 'offerings' && (props.programOptions.length === 0 || props.semesterOptions.length === 0)
      ? 'Il faut d’abord au moins une filière (onglet « Établissements et filières ») et un semestre (onglet « Niveaux et semestres »).'
      : form.entity === 'programs' && props.facultyOptions.length === 0
        ? 'Ajoutez d’abord un établissement.'
        : form.entity === 'semesters' && props.levelOptions.length === 0
          ? 'Ajoutez d’abord un niveau.'
          : undefined;

  return (
    <EntityFormDialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      title={title}
      submitLabel={edit ? 'Enregistrer' : form.entity === 'offerings' ? 'Rattacher' : 'Ajouter'}
      fields={missingPrerequisite ? [] : fields}
      initialValues={form.initial}
      onSubmit={async (values) => {
        if (missingPrerequisite) return { statusCode: 0, code: 'PREREQUISITE', message: missingPrerequisite };
        const name = String(values.name ?? values.label ?? '');
        const body = form.entity === 'offerings' ? { ...values, subjectId: form.initial?.subjectId } : values;
        return mutate(
          () => (form.mode === 'edit' ? updateEntity[form.entity](form.id, body) : createEntity[form.entity](body)),
          done(name),
        );
      }}
    />
  );
}
