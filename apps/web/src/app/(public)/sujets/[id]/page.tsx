import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ArchiveSheet } from '@/components/archive/archive-sheet';
import { PdfViewer } from '@/components/documents/pdf-viewer';
import { ReportButton } from '@/components/documents/report-button';
import { Button } from '@/components/ui/button';
import {
  type DocumentDetail,
  evalTypeLabel,
  fileUrl,
  formatDate,
  formatDuration,
  formatLabel,
  previewKind,
} from '@/lib/documents';
import { getPublishedDocument } from '@/lib/documents.server';

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  await connection();
  const doc = await getPublishedDocument(id).catch(() => null);
  if (!doc) return { title: 'Sujet introuvable' };
  return {
    title: `${doc.title} (${doc.academicYear})`,
    description: `${evalTypeLabel[doc.evalType]} de ${doc.subject.name}, ${doc.level.label}, ${doc.semester.label}, année ${doc.academicYear}.`,
  };
}

function Downloads({ doc }: { doc: DocumentDetail }) {
  if (!doc.file) return null;
  const isWord = doc.file.mimeType.includes('wordprocessingml');
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild>
        <a href={fileUrl(doc.id, { download: true })} download>
          <Download aria-hidden />
          Télécharger{isWord ? ' en PDF' : ''}
        </a>
      </Button>
      {isWord && (
        <Button asChild variant="secondaire">
          <a href={fileUrl(doc.id, { original: true, download: true })} download>
            <Download aria-hidden />
            Fichier Word d’origine
          </a>
        </Button>
      )}
    </div>
  );
}

async function DocumentContent({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  const doc = await getPublishedDocument(id);
  if (!doc) notFound();

  const kind = previewKind(doc.file);
  const programs = doc.programs;
  const firstProgram = programs[0];
  const unavailable = (
    <p className="text-texte">
      L’aperçu ne peut pas être affiché sur cet appareil.{' '}
      <a href={fileUrl(doc.id, { download: true })} className="font-semibold text-encre underline">
        Télécharger le sujet
      </a>{' '}
      pour l’ouvrir.
    </p>
  );

  return (
    <>
      <nav aria-label="Fil d’Ariane" className="text-petit text-texte-doux">
        <ol className="flex flex-wrap gap-1">
          <li>
            <Link href="/" className="text-encre underline">
              Accueil
            </Link>
            <span aria-hidden> / </span>
          </li>
          {firstProgram && (
            <li>
              <Link href={`/etablissements/${firstProgram.faculty.slug}/${firstProgram.slug}`} className="text-encre underline">
                {firstProgram.name}
              </Link>
              <span aria-hidden> / </span>
            </li>
          )}
          <li>
            <Link
              href={`/recherche?subjectId=${doc.subject.id}&semesterId=${doc.semester.id}`}
              className="text-encre underline"
            >
              {doc.subject.name}
            </Link>
          </li>
        </ol>
      </nav>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[24rem_1fr]">
        <div className="grid gap-5 lg:sticky lg:top-6">
          <ArchiveSheet
            institution="Université Aube Nouvelle"
            title={<h1 className="font-serif text-titre-3 font-semibold leading-tight">{doc.title}</h1>}
            fields={[
              { label: 'Année académique', value: doc.academicYear },
              {
                label: programs.length > 1 ? 'Filières' : 'Filière',
                value: programs.length > 0 ? programs.map((p) => p.name).join(', ') : '—',
              },
              { label: 'Niveau', value: `${doc.level.label}, ${doc.semester.label}` },
              { label: 'Matière', value: doc.subject.name },
              { label: 'Épreuve', value: evalTypeLabel[doc.evalType] },
              ...(doc.durationMinutes ? [{ label: 'Durée', value: formatDuration(doc.durationMinutes) }] : []),
              ...(doc.teacherName ? [{ label: 'Enseignant', value: doc.teacherName }] : []),
            ]}
          />
          <Downloads doc={doc} />
          <dl className="grid gap-1 text-petit text-texte-doux">
            {doc.file && (
              <div>
                <dt className="inline">Format : </dt>
                <dd className="inline">
                  {formatLabel(doc.file.mimeType)}
                  {doc.file.pageCount ? `, ${doc.file.pageCount} page${doc.file.pageCount > 1 ? 's' : ''}` : ''}
                </dd>
              </div>
            )}
            {doc.publishedAt && (
              <div>
                <dt className="inline">Mis en ligne le </dt>
                <dd className="inline">{formatDate(doc.publishedAt)}</dd>
              </div>
            )}
            {doc.downloadCount > 0 && (
              <div>
                <dt className="sr-only">Téléchargements</dt>
                <dd>
                  Téléchargé {doc.downloadCount.toLocaleString('fr-FR')} fois
                </dd>
              </div>
            )}
          </dl>
          {doc.description && <p className="max-w-[60ch] whitespace-pre-line text-texte">{doc.description}</p>}
          <div>
            <ReportButton documentId={doc.id} />
          </div>
        </div>

        <div className="min-w-0">
          {kind === 'pdf' && <PdfViewer url={fileUrl(doc.id)} title={doc.title} fallback={unavailable} />}
          {kind === 'image' && (
            // Image du sujet servie par l'API (photo ou scan) : affichée telle quelle, sans redimensionnement serveur.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={fileUrl(doc.id)}
              alt={`Sujet : ${doc.title}`}
              className="mx-auto h-auto max-w-full rounded-fiche border border-trait bg-papier shadow-fiche"
            />
          )}
          {kind === null && <div className="rounded-fiche border border-trait bg-brume p-6">{unavailable}</div>}
        </div>
      </div>
    </>
  );
}

function DocumentSkeleton() {
  return (
    <div aria-busy="true" aria-label="Chargement du sujet" className="grid gap-8 lg:grid-cols-[24rem_1fr]">
      <div className="h-96 animate-pulse rounded-fiche bg-brume" />
      <div className="aspect-[1/1.41] animate-pulse rounded-fiche bg-brume" />
    </div>
  );
}

export default function DocumentPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 md:py-12">
      <Suspense fallback={<DocumentSkeleton />}>
        <DocumentContent params={params} />
      </Suspense>
    </div>
  );
}
