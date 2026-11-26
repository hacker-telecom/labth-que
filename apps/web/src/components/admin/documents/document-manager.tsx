'use client';

import { Archive, ExternalLink, FilePlus2, Pencil, RefreshCw, RotateCcw, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form';
import { StatusPill } from '@/components/ui/status';
import { browserApi, fieldErrors, readApiError } from '@/lib/api/browser';
import {
  type AdminDocument,
  documentPath,
  type EvalType,
  evalTypeLabel,
  evalTypes,
  formatDate,
  formatDuration,
  formatLabel,
  formatSize,
  recentAcademicYears,
} from '@/lib/documents';
import { DocumentStatusPill, isProcessing, processingText, scanText } from './status';

const ACCEPT = '.pdf,.docx,.jpg,.jpeg,.png';

export function DocumentManager({ doc }: { doc: AdminDocument }) {
  const router = useRouter();
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  const [dialog, setDialog] = useState<'archive' | 'version' | 'edit'>();

  const latest = doc.versions[0];
  const current = doc.versions.find((v) => v.isCurrent) ?? latest;
  const working = doc.versions.some((v) => isProcessing(v.file));
  const ready = current && ['CLEAN', 'SKIPPED'].includes(current.file.scanStatus) && !isProcessing(current.file);

  // Pendant le traitement par le worker, la fiche se met à jour toute seule.
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [working, router]);

  async function run(name: string, action: () => Promise<{ error?: unknown }>) {
    setPending(name);
    setError(undefined);
    try {
      const { error: apiError } = await action();
      if (apiError) setError(readApiError(apiError).message);
      else router.refresh();
    } catch (cause) {
      setError(readApiError(cause).message);
    } finally {
      setPending(undefined);
    }
  }
  const path = { params: { path: { id: doc.id } } };

  const scan = latest ? scanText(latest.file.scanStatus, latest.file.scanSignature) : undefined;
  const processing = latest ? processingText(latest.file) : undefined;

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <DocumentStatusPill status={doc.status} />
        {doc.status === 'PUBLISHED' && (
          <Link href={documentPath(doc.id)} className="inline-flex items-center gap-1 text-petit font-semibold text-encre">
            <ExternalLink aria-hidden className="size-4" />
            Voir la page publique
          </Link>
        )}
      </div>
      {doc.status === 'ARCHIVED' && doc.archiveReason && (
        <p className="max-w-[64ch] border-l-2 border-trait pl-4 text-texte">
          Archivé{doc.archivedAt ? ` le ${formatDate(doc.archivedAt)}` : ''} : {doc.archiveReason}
        </p>
      )}

      {latest && scan && processing && (
        <section aria-labelledby="traitement" className="rounded-fiche bg-papier p-6 shadow-[0_1px_0_#d6deeb]">
          <h2 id="traitement" className="text-titre-4 font-semibold">
            Traitement du fichier{doc.versions.length > 1 ? ` (version ${latest.versionNo})` : ''}
          </h2>
          <dl className="mt-4 grid gap-3" aria-live="polite">
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-center">
              <dt className="text-petit text-texte-doux">Antivirus</dt>
              <dd>
                <StatusPill tone={scan.tone}>{scan.text}</StatusPill>
              </dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-center">
              <dt className="text-petit text-texte-doux">Texte</dt>
              <dd>
                <StatusPill tone={processing.tone}>{processing.text}</StatusPill>
              </dd>
            </div>
          </dl>
          {working && (
            <p className="mt-4 text-petit text-texte-doux">
              Cette fiche se met à jour automatiquement. Une fois le traitement terminé, le sujet est publié si vous l’avez
              demandé.
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="actions">
        <h2 id="actions" className="sr-only">
          Actions
        </h2>
        <FormError message={error} />
        <div className="mt-2 flex flex-wrap gap-2">
          {(doc.status === 'DRAFT' || doc.status === 'PENDING_REVIEW') && (
            <Button
              disabled={!ready || pending !== undefined}
              onClick={() => run('publish', () => browserApi.POST('/api/admin/documents/{id}/publish', path))}
            >
              <Send aria-hidden />
              {pending === 'publish' ? 'Publication…' : 'Publier'}
            </Button>
          )}
          <Button variant="secondaire" disabled={pending !== undefined} onClick={() => setDialog('edit')}>
            <Pencil aria-hidden />
            Modifier les informations
          </Button>
          {doc.status === 'ARCHIVED' ? (
            <Button
              variant="secondaire"
              disabled={pending !== undefined}
              onClick={() => run('restore', () => browserApi.POST('/api/admin/documents/{id}/restore', path))}
            >
              <RotateCcw aria-hidden />
              {pending === 'restore' ? 'Restauration…' : 'Restaurer'}
            </Button>
          ) : (
            <Button variant="secondaire" disabled={pending !== undefined} onClick={() => setDialog('archive')}>
              <Archive aria-hidden />
              Archiver
            </Button>
          )}
          {doc.status !== 'ARCHIVED' && (
            <Button variant="secondaire" disabled={pending !== undefined || working} onClick={() => setDialog('version')}>
              <FilePlus2 aria-hidden />
              Remplacer le fichier
            </Button>
          )}
          {latest &&
            latest.file.scanStatus !== 'INFECTED' &&
            (latest.file.processingStatus === 'FAILED' || latest.file.scanStatus === 'ERROR') && (
              <Button
                variant="secondaire"
                disabled={pending !== undefined}
                onClick={() => run('reprocess', () => browserApi.POST('/api/admin/documents/{id}/reprocess', path))}
              >
                <RefreshCw aria-hidden />
                {pending === 'reprocess' ? 'Relance…' : 'Relancer le traitement'}
              </Button>
            )}
        </div>
        {(doc.status === 'DRAFT' || doc.status === 'PENDING_REVIEW') && !ready && (
          <p className="mt-2 text-petit text-texte-doux">La publication sera possible une fois le fichier analysé.</p>
        )}
      </section>

      <section aria-labelledby="fiche" className="rounded-fiche bg-papier p-6 shadow-[0_1px_0_#d6deeb]">
        <h2 id="fiche" className="text-titre-4 font-semibold">
          Classement
        </h2>
        <dl className="mt-4 grid gap-x-8 gap-y-3 text-petit sm:grid-cols-2">
          {[
            ['Matière', doc.subject.name],
            ['Filières', doc.programs.map((p) => p.name).join(', ') || '—'],
            ['Niveau et semestre', `${doc.level.label}, ${doc.semester.label}`],
            ['Année universitaire', doc.academicYear],
            ['Type d’épreuve', evalTypeLabel[doc.evalType]],
            ['Année de l’épreuve', doc.examYear ? String(doc.examYear) : '—'],
            ['Durée', doc.durationMinutes ? formatDuration(doc.durationMinutes) : '—'],
            ['Enseignant', doc.teacherName ?? '—'],
            ['Mots-clés', doc.keywords.length > 0 ? doc.keywords.join(', ') : '—'],
            ['Déposé par', `${doc.author.firstName} ${doc.author.lastName}`],
            ['Téléchargements', doc.downloadCount.toLocaleString('fr-FR')],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-texte-doux">{label}</dt>
              <dd className="text-texte">{value}</dd>
            </div>
          ))}
        </dl>
        {doc.description && <p className="mt-4 max-w-[64ch] whitespace-pre-line text-texte">{doc.description}</p>}
      </section>

      <section aria-labelledby="versions">
        <h2 id="versions" className="text-titre-4 font-semibold">
          Versions du fichier
        </h2>
        <ul className="mt-3 divide-y divide-trait border-y border-trait">
          {doc.versions.map((version) => {
            const openable = ['CLEAN', 'SKIPPED'].includes(version.file.scanStatus);
            return (
              <li key={version.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3 text-petit">
                <div className="min-w-0">
                  <p className="font-semibold text-texte">
                    Version {version.versionNo}
                    {version.isCurrent && <span className="ml-2 font-normal text-succes">(en ligne)</span>}
                  </p>
                  <p className="text-texte-doux">
                    {version.file.originalFilename}, {formatLabel(version.file.mimeType)}, {formatSize(version.file.sizeBytes)},
                    déposée le {formatDate(version.createdAt)}
                  </p>
                  {version.changeNote && <p className="text-texte">{version.changeNote}</p>}
                </div>
                {openable ? (
                  <a
                    href={`/api/admin/documents/${doc.id}/versions/${version.id}/file?variant=original&download=1`}
                    download
                    className="font-semibold text-encre underline"
                  >
                    Télécharger
                  </a>
                ) : (
                  <span className="text-texte-doux">{scanText(version.file.scanStatus, version.file.scanSignature).text}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {dialog === 'archive' && (
        <ArchiveDialog
          onClose={() => setDialog(undefined)}
          onConfirm={(reason) =>
            run('archive', () => browserApi.POST('/api/admin/documents/{id}/archive', { ...path, body: { reason } })).then(
              () => setDialog(undefined),
            )
          }
          pending={pending === 'archive'}
        />
      )}
      {dialog === 'edit' && (
        <EditDialog
          doc={doc}
          onClose={() => setDialog(undefined)}
          onDone={() => {
            setDialog(undefined);
            router.refresh();
          }}
        />
      )}
      {dialog === 'version' && (
        <VersionDialog
          documentId={doc.id}
          onClose={() => setDialog(undefined)}
          onDone={() => {
            setDialog(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function ArchiveDialog({
  onClose,
  onConfirm,
  pending,
}: {
  onClose: () => void;
  onConfirm: (reason: string) => void;
  pending: boolean;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Archiver ce sujet"
      description="Il disparaît du site public mais reste conservé ici, avec son historique. Vous pourrez le restaurer."
    >
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim().length < 3) {
            setError('Indiquez le motif de l’archivage.');
            return;
          }
          onConfirm(reason.trim());
        }}
      >
        <Field label="Motif" error={error} hint="Par exemple : sujet erroné, remplacé par une version corrigée.">
          {(props) => <Textarea {...props} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Archivage…' : 'Archiver'}
          </Button>
          <Button variant="discret" onClick={onClose}>
            Annuler
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function VersionDialog({ documentId, onClose, onDone }: { documentId: string; onClose: () => void; onDone: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError('Choisissez le nouveau fichier.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const res = await fetch(`/api/admin/documents/${documentId}/versions`, {
        method: 'POST',
        body: data,
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.message ?? `L’envoi a échoué (erreur ${res.status}).`);
        return;
      }
      onDone();
    } catch {
      setError('Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Remplacer le fichier"
      description="La nouvelle version est analysée puis mise en ligne à la place de l’actuelle. L’ancienne reste dans l’historique."
    >
      <form onSubmit={onSubmit} className="grid gap-5">
        <FormError message={error} />
        <Field label="Nouveau fichier" hint="PDF, Word (.docx), photo JPEG ou PNG.">
          {(props) => <Input {...props} name="file" type="file" accept={ACCEPT} className="h-auto py-2" />}
        </Field>
        <Field label="Ce qui change" optional hint="Par exemple : énoncé de l’exercice 2 corrigé.">
          {(props) => <Input {...props} name="changeNote" maxLength={1000} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Envoi…' : 'Envoyer la nouvelle version'}
          </Button>
          <Button variant="discret" onClick={onClose}>
            Annuler
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Corriger les informations d'un sujet (titre, année, type, enseignant…).
 * La modification est journalisée avec l'état avant et après.
 */
function EditDialog({ doc, onClose, onDone }: { doc: AdminDocument; onClose: () => void; onDone: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const years = recentAcademicYears();
  if (!years.includes(doc.academicYear)) years.push(doc.academicYear);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const optionalInt = (name: string) => (text(name) ? Number(text(name)) : null);
    setPending(true);
    setError(undefined);
    setErrors({});
    try {
      const { error: apiError } = await browserApi.PATCH('/api/admin/documents/{id}', {
        params: { path: { id: doc.id } },
        body: {
          title: text('title'),
          academicYear: text('academicYear'),
          evalType: text('evalType') as EvalType,
          examYear: optionalInt('examYear'),
          durationMinutes: optionalInt('durationMinutes'),
          teacherName: text('teacherName') || null,
          description: text('description') || null,
          keywords: [
            ...new Set(
              text('keywords')
                .split(',')
                .map((k) => k.trim().toLowerCase())
                .filter(Boolean),
            ),
          ],
        },
      });
      if (apiError) {
        const body = readApiError(apiError);
        const byField = fieldErrors(body);
        setErrors(byField);
        setError(Object.keys(byField).length > 0 ? 'Certains champs sont à corriger.' : body.message);
        return;
      }
      onDone();
    } catch (cause) {
      setError(readApiError(cause).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title="Modifier les informations" className="sm:max-w-2xl">
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <FormError message={error} />
        <Field label="Titre" error={errors.title}>
          {(props) => <Input {...props} name="title" defaultValue={doc.title} maxLength={300} required />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Type d’épreuve" error={errors.evalType}>
            {(props) => (
              <Select {...props} name="evalType" defaultValue={doc.evalType}>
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
              <Select {...props} name="academicYear" defaultValue={doc.academicYear}>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Année de l’épreuve" optional error={errors.examYear}>
            {(props) => <Input {...props} name="examYear" inputMode="numeric" maxLength={4} defaultValue={doc.examYear ?? ''} />}
          </Field>
          <Field label="Durée en minutes" optional error={errors.durationMinutes}>
            {(props) => (
              <Input {...props} name="durationMinutes" inputMode="numeric" maxLength={4} defaultValue={doc.durationMinutes ?? ''} />
            )}
          </Field>
          <Field label="Enseignant" optional error={errors.teacherName}>
            {(props) => <Input {...props} name="teacherName" maxLength={200} defaultValue={doc.teacherName ?? ''} />}
          </Field>
        </div>
        <Field label="Mots-clés" optional hint="Séparés par des virgules." error={errors.keywords}>
          {(props) => <Input {...props} name="keywords" maxLength={1000} defaultValue={doc.keywords.join(', ')} />}
        </Field>
        <Field label="Description" optional error={errors.description}>
          {(props) => <Textarea {...props} name="description" maxLength={5000} defaultValue={doc.description ?? ''} />}
        </Field>
        <p className="text-petit text-texte-doux">
          La matière et le semestre ne se modifient pas ici : si le sujet est mal classé, archivez-le et déposez-le à nouveau.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
          <Button variant="discret" onClick={onClose}>
            Annuler
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
