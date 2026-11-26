'use client';

import { Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import type { StructureSnapshot } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form';
import type { ApiErrorBody } from '@/lib/api/browser';
import { fieldErrors } from '@/lib/api/browser';
import { type EvalType, evalTypeLabel, evalTypes, recentAcademicYears, type UploadResult } from '@/lib/documents';

const ACCEPT = '.pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png';
const live = <T extends { isActive: boolean; archivedAt: string | null }>(items: T[]) =>
  items.filter((i) => i.isActive && !i.archivedAt);

type Outcome = { kind: 'idle' } | { kind: 'similar'; result: UploadResult } | { kind: 'duplicate'; body: ApiErrorBody };

/**
 * Envoie le formulaire avec XMLHttpRequest pour afficher la progression :
 * sur une connexion lente, un fichier de 20 Mo peut prendre plusieurs minutes.
 */
function send(form: FormData, onProgress: (ratio: number) => void): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/documents');
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.response });
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(form);
  });
}

export function UploadForm({ structure, maxMb }: { structure: StructureSnapshot; maxMb: number }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [programId, setProgramId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [evalType, setEvalType] = useState<EvalType>('EXAMEN_FINAL');
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });

  const faculties = useMemo(() => live(structure.faculties), [structure]);
  const programs = useMemo(() => live(structure.programs), [structure]);
  const offerings = useMemo(() => live(structure.offerings).filter((o) => o.programId === programId), [structure, programId]);
  const semesters = useMemo(() => {
    const ids = new Set(offerings.map((o) => o.semesterId));
    return live(structure.semesters)
      .filter((s) => ids.has(s.id))
      .map((s) => ({ ...s, level: structure.levels.find((l) => l.id === s.levelId) }))
      .sort((a, b) => (a.level?.sortOrder ?? 0) - (b.level?.sortOrder ?? 0) || a.sortOrder - b.sortOrder);
  }, [structure, offerings]);
  const subjects = useMemo(() => {
    const ids = new Set(offerings.filter((o) => o.semesterId === semesterId).map((o) => o.subjectId));
    return live(structure.subjects)
      .filter((s) => ids.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [structure, offerings, semesterId]);

  // Titre proposé tant que l'utilisateur ne l'a pas saisi lui-même.
  const suggestTitle = (type: EvalType, subject: string) => {
    if (titleEdited) return;
    const name = structure.subjects.find((s) => s.id === subject)?.name;
    setTitle(name ? `${evalTypeLabel[type]} de ${name}` : '');
  };

  async function submit(allowDuplicate: boolean) {
    const formElement = formRef.current;
    if (!formElement) return;
    const data = new FormData(formElement);
    const file = data.get('file');
    setError(undefined);
    setErrors({});
    if (!(file instanceof File) || file.size === 0) {
      setErrors({ file: 'Choisissez le fichier du sujet.' });
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setErrors({ file: `Ce fichier dépasse ${maxMb} Mo. Compressez-le ou scannez-le en noir et blanc.` });
      return;
    }
    data.set('publish', data.get('publish') ? 'true' : 'false');
    if (allowDuplicate) data.set('allowDuplicate', 'true');

    setProgress(0);
    try {
      const { status, body } = await send(data, setProgress);
      if (status === 201) {
        const result = body as UploadResult;
        if (result.similar.length > 0 || !result.processingQueued) {
          setOutcome({ kind: 'similar', result });
          return;
        }
        router.push(`/admin/documents/${result.document.id}`);
        return;
      }
      const apiError = (body ?? {}) as ApiErrorBody;
      if (apiError.code === 'DUPLICATE_FILE') {
        setOutcome({ kind: 'duplicate', body: apiError });
        return;
      }
      if (status === 401) {
        setError('Votre session a expiré. Reconnectez-vous, puis déposez le fichier à nouveau.');
        return;
      }
      const byField = fieldErrors(apiError);
      setErrors(byField);
      setError(
        Object.keys(byField).length > 0
          ? 'Certains champs sont à corriger.'
          : (apiError.message ?? `Le dépôt a échoué (erreur ${status}).`),
      );
    } catch {
      setError('Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.');
    } finally {
      setProgress(undefined);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(false);
  }

  if (outcome.kind === 'similar') {
    const { document, similar, processingQueued } = outcome.result;
    return (
      <div className="grid max-w-2xl gap-5 rounded-fiche bg-papier p-6 shadow-[0_1px_0_#d6deeb]">
        <p className="font-semibold text-succes">Le sujet « {document.title} » a été déposé.</p>
        {!processingQueued && (
          <p className="rounded-doux bg-attention-fond px-4 py-3 text-attention">
            Le traitement n’a pas pu être lancé (file de traitement indisponible). Relancez-le depuis la fiche du sujet.
          </p>
        )}
        {similar.length > 0 && (
          <div>
            <p className="text-texte">
              Des sujets au titre très proche existent déjà pour cette matière, cette année et ce type d’épreuve. Vérifiez
              qu’il ne s’agit pas d’un doublon :
            </p>
            <ul className="mt-2 list-disc pl-5">
              {similar.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/documents/${s.id}`} className="text-encre underline">
                    {s.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <Button asChild>
            <Link href={`/admin/documents/${document.id}`} className="no-underline">
              Ouvrir la fiche du sujet déposé
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const selectedProgramHasSubjects = programId === '' || offerings.length > 0;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-8">
      <FormError message={error} />

      {outcome.kind === 'duplicate' && (
        <div role="alert" className="grid gap-3 rounded-doux bg-attention-fond px-4 py-4 text-attention">
          <p className="font-semibold">{outcome.body.message}</p>
          <ul className="list-disc pl-5">
            {((outcome.body.details as { documents?: { id: string; title: string }[] })?.documents ?? []).map((d) => (
              <li key={d.id}>
                <Link href={`/admin/documents/${d.id}`} className="text-attention underline">
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondaire" size="compact" onClick={() => void submit(true)} disabled={progress !== undefined}>
              Déposer quand même
            </Button>
            <Button variant="discret" size="compact" onClick={() => setOutcome({ kind: 'idle' })}>
              Annuler
            </Button>
          </div>
        </div>
      )}

      <fieldset className="grid gap-5">
        <legend className="mb-3 font-serif text-titre-4 font-semibold text-encre">Fichier</legend>
        <Field
          label="Fichier du sujet"
          hint={`PDF, Word (.docx), photo JPEG ou PNG. ${maxMb} Mo au plus. Les scans et les photos sont lus automatiquement.`}
          error={errors.file}
        >
          {(props) => <Input {...props} name="file" type="file" accept={ACCEPT} required className="h-auto py-2" />}
        </Field>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-3 font-serif text-titre-4 font-semibold text-encre">Classement</legend>
        <Field label="Filière" error={errors.programId}>
          {(props) => (
            <Select
              {...props}
              value={programId}
              required
              onChange={(e) => {
                setProgramId(e.target.value);
                setSemesterId('');
                setSubjectId('');
                suggestTitle(evalType, '');
              }}
            >
              <option value="">Choisir une filière</option>
              {faculties.map((faculty) => (
                <optgroup key={faculty.id} label={faculty.name}>
                  {programs
                    .filter((p) => p.facultyId === faculty.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
        {!selectedProgramHasSubjects && (
          <p className="rounded-doux bg-attention-fond px-4 py-3 text-petit text-attention">
            Aucune matière n’est rattachée à cette filière. Ajoutez ses matières dans{' '}
            <Link href="/admin/structure" className="font-semibold text-attention underline">
              Structure universitaire
            </Link>
            .
          </p>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Semestre" error={errors.semesterId}>
            {(props) => (
              <Select
                {...props}
                name="semesterId"
                value={semesterId}
                required
                disabled={semesters.length === 0}
                onChange={(e) => {
                  setSemesterId(e.target.value);
                  setSubjectId('');
                  suggestTitle(evalType, '');
                }}
              >
                <option value="">Choisir un semestre</option>
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.level ? `${s.level.label}, ` : ''}
                    {s.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label="Matière"
            error={errors.subjectId}
            hint="Une matière de tronc commun apparaîtra dans toutes ses filières."
          >
            {(props) => (
              <Select
                {...props}
                name="subjectId"
                value={subjectId}
                required
                disabled={subjects.length === 0}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  suggestTitle(evalType, e.target.value);
                }}
              >
                <option value="">Choisir une matière</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.code ? ` (${s.code})` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-3 font-serif text-titre-4 font-semibold text-encre">Épreuve</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Type d’épreuve" error={errors.evalType}>
            {(props) => (
              <Select
                {...props}
                name="evalType"
                value={evalType}
                onChange={(e) => {
                  const type = e.target.value as EvalType;
                  setEvalType(type);
                  suggestTitle(type, subjectId);
                }}
              >
                {evalTypes.map((type) => (
                  <option key={type} value={type}>
                    {evalTypeLabel[type]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Année universitaire" error={errors.academicYear}>
            {(props) => (
              <Select {...props} name="academicYear" required defaultValue="">
                <option value="" disabled>
                  Choisir l’année
                </option>
                {recentAcademicYears().map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Titre" error={errors.title} hint="Proposé à partir de la matière et du type ; modifiable.">
          {(props) => (
            <Input
              {...props}
              name="title"
              required
              maxLength={300}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleEdited(true);
              }}
            />
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Année de l’épreuve" optional error={errors.examYear}>
            {(props) => <Input {...props} name="examYear" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} />}
          </Field>
          <Field label="Durée en minutes" optional error={errors.durationMinutes}>
            {(props) => <Input {...props} name="durationMinutes" inputMode="numeric" maxLength={4} />}
          </Field>
          <Field label="Enseignant" optional error={errors.teacherName}>
            {(props) => <Input {...props} name="teacherName" maxLength={200} />}
          </Field>
        </div>
        <Field label="Mots-clés" optional hint="Séparés par des virgules : intégrales, suites, convergence." error={errors.keywords}>
          {(props) => <Input {...props} name="keywords" maxLength={1000} />}
        </Field>
        <Field label="Description" optional error={errors.description}>
          {(props) => <Textarea {...props} name="description" maxLength={5000} />}
        </Field>
      </fieldset>

      <label className="flex items-start gap-3 text-texte">
        <input type="checkbox" name="publish" defaultChecked className="mt-1 size-4 accent-encre" />
        <span>
          Publier automatiquement dès que le fichier est analysé et son texte extrait.
          <span className="block text-petit text-texte-doux">Décochez pour le garder en brouillon et le publier plus tard.</span>
        </span>
      </label>

      <div className="grid gap-3">
        {progress !== undefined && (
          <div>
            <progress value={progress} max={1} className="h-2 w-full accent-encre" aria-label="Envoi du fichier" />
            <p className="mt-1 text-petit text-texte-doux" aria-live="polite">
              {progress < 1 ? `Envoi du fichier : ${Math.round(progress * 100)} %` : 'Enregistrement…'}
            </p>
          </div>
        )}
        <div>
          <Button type="submit" disabled={progress !== undefined}>
            <Upload aria-hidden />
            {progress !== undefined ? 'Dépôt en cours…' : 'Déposer le sujet'}
          </Button>
        </div>
      </div>
    </form>
  );
}
