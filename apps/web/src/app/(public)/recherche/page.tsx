import { X } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { DocumentResult } from '@/components/documents/document-result';
import { SearchForm, type SearchValues } from '@/components/documents/search-form';
import { getAcademicTree } from '@/lib/academic';
import type { SearchParams } from '@/lib/documents';
import { searchDocuments } from '@/lib/documents.server';

export const metadata: Metadata = { title: 'Rechercher un sujet' };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE_SIZE = 20;
const plural = (n: number, word: string) => (n > 1 ? `${word}s` : word);
const FIELDS = ['q', 'programId', 'evalType', 'academicYear', 'subjectId', 'semesterId'] as const;

function readValues(raw: Record<string, string | string[] | undefined>): SearchValues & { page: number } {
  const values: SearchValues & { page: number } = { page: 1 };
  for (const field of FIELDS) {
    const value = raw[field];
    const text = (Array.isArray(value) ? value[0] : value)?.trim();
    if (text) values[field] = text;
  }
  const page = Number(Array.isArray(raw.page) ? raw.page[0] : raw.page);
  if (Number.isInteger(page) && page > 1 && page <= 500) values.page = page;
  return values;
}

function hrefWith(values: SearchValues, changes: Partial<Record<keyof SearchValues | 'page', string | undefined>>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...values, ...changes })) {
    if (value !== undefined && value !== '' && !(key === 'page' && value === '1')) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/recherche?${query}` : '/recherche';
}

async function Results({ searchParams }: PageProps) {
  await connection();
  const { page, ...values } = readValues(await searchParams);
  const [tree, result] = await Promise.all([
    getAcademicTree().catch(() => undefined),
    searchDocuments({ ...values, page, pageSize: PAGE_SIZE } as SearchParams),
  ]);

  const form = (
    <div className="border-b border-trait pb-8">
      <SearchForm values={values} tree={tree} />
    </div>
  );

  if (!result.ok) {
    return (
      <>
        {form}
        <div role="alert" className="mt-8 max-w-[60ch] rounded-doux bg-erreur-fond px-4 py-3 text-erreur">
          {result.reason === 'rate-limited' ? (
            'Trop de recherches en peu de temps depuis votre connexion. Patientez une minute, puis relancez la recherche.'
          ) : (
            <>
              Un des critères de recherche n’est pas valide.{' '}
              <Link href="/recherche" className="font-semibold text-erreur underline">
                Recommencer une recherche
              </Link>
            </>
          )}
        </div>
      </>
    );
  }

  const { items, total } = result.data;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const subjectName = values.subjectId ? items[0]?.subject.name : undefined;
  const isFiltered = Object.values(values).some(Boolean);

  return (
    <>
      {form}
      {values.subjectId && (
        <p className="mt-6 flex flex-wrap items-center gap-3 text-petit text-texte">
          Matière : <strong>{subjectName ?? 'matière choisie'}</strong>
          <Link
            href={hrefWith(values, { subjectId: undefined, semesterId: undefined, page: undefined })}
            className="inline-flex items-center gap-1 rounded-doux border border-trait px-2 py-1 text-encre no-underline hover:border-encre"
          >
            <X aria-hidden className="size-4" />
            Retirer ce filtre
          </Link>
        </p>
      )}

      <section aria-labelledby="resultats" className="mt-8">
        <h2 id="resultats" className="text-titre-4 font-semibold" aria-live="polite">
          {total === 0
            ? 'Aucun sujet trouvé'
            : `${total.toLocaleString('fr-FR')} ${plural(total, 'sujet')} ${plural(total, isFiltered ? 'trouvé' : 'publié')}`}
          {values.q && total > 0 && <span className="font-normal text-texte-doux"> pour « {values.q} »</span>}
        </h2>

        {total === 0 ? (
          <div className="mt-4 max-w-[64ch] text-texte">
            {isFiltered ? (
              <ul className="list-disc space-y-1 pl-5 text-texte-doux">
                <li>Vérifiez l’orthographe, ou essayez un mot plus général (« dérivée » plutôt que « dérivées partielles »).</li>
                <li>Retirez un filtre : filière, type d’épreuve ou année.</li>
                <li>
                  <Link href="/recherche" className="text-encre underline">
                    Voir tous les sujets publiés
                  </Link>
                </li>
              </ul>
            ) : (
              <p className="text-texte-doux">Aucun sujet n’a encore été publié. Ils apparaîtront ici dès leur mise en ligne.</p>
            )}
          </div>
        ) : (
          <div className="mt-2 border-t border-trait">
            {items.map((doc) => (
              <DocumentResult key={doc.id} doc={doc} />
            ))}
          </div>
        )}

        {pages > 1 && (
          <nav aria-label="Pages de résultats" className="mt-8 flex items-center justify-between gap-4 text-petit">
            {page > 1 ? (
              <Link href={hrefWith(values, { page: String(page - 1) })} className="font-semibold text-encre underline">
                Page précédente
              </Link>
            ) : (
              <span />
            )}
            <span className="text-texte-doux">
              Page {page} sur {pages}
            </span>
            {page < pages ? (
              <Link href={hrefWith(values, { page: String(page + 1) })} className="font-semibold text-encre underline">
                Page suivante
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>
    </>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Recherche en cours" className="space-y-4">
      <div className="h-12 w-full animate-pulse rounded-doux bg-brume" />
      {[0, 1, 2].map((row) => (
        <div key={row} className="h-20 w-full animate-pulse rounded-doux bg-brume" />
      ))}
    </div>
  );
}

export default function SearchPage({ searchParams }: PageProps) {
  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 md:py-14">
      <h1 className="mb-6 text-titre-1 font-semibold">Rechercher un sujet</h1>
      <Suspense fallback={<ResultsSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
