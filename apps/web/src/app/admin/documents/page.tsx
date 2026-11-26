import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { DocumentStatusPill, isProcessing } from '@/components/admin/documents/status';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { type DocumentStatus, evalTypeLabel, formatDate, statusLabel } from '@/lib/documents';
import { listAdminDocuments } from '@/lib/documents.server';

export const metadata: Metadata = { title: 'Sujets' };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const filters: { status?: DocumentStatus; label: string }[] = [
  { label: 'Tous' },
  { status: 'PENDING_REVIEW', label: statusLabel.PENDING_REVIEW },
  { status: 'DRAFT', label: 'Brouillons' },
  { status: 'PUBLISHED', label: 'Publiés' },
  { status: 'REJECTED', label: 'Refusés' },
  { status: 'ARCHIVED', label: 'Archivés' },
];

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

async function DocumentList({ searchParams }: PageProps) {
  const raw = await searchParams;
  const status = filters.find((f) => f.status === first(raw.statut))?.status;
  const q = first(raw.q);
  const page = Math.max(1, Number(first(raw.page)) || 1);
  const list = await listAdminDocuments({ status, q, page });
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const href = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ statut: status, q, ...changes })) if (v) params.set(k, v);
    const query = params.toString();
    return query ? `/admin/documents?${query}` : '/admin/documents';
  };

  return (
    <>
      <nav aria-label="Filtrer par état" className="flex flex-wrap gap-1 border-b border-trait">
        {filters.map((filter) => {
          const active = filter.status === status;
          return (
            <Link
              key={filter.label}
              href={href({ statut: filter.status, page: undefined })}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-petit font-semibold no-underline',
                active ? 'border-encre text-encre' : 'border-transparent text-texte-doux hover:text-encre',
              )}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      <form action="/admin/documents" method="get" className="mt-5 flex max-w-xl gap-2">
        {status && <input type="hidden" name="statut" value={status} />}
        <label htmlFor="admin-q" className="sr-only">
          Titre ou matière
        </label>
        <input
          id="admin-q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Titre ou matière"
          className="h-10 min-w-0 flex-1 rounded-doux border border-trait bg-papier px-3 text-corps"
        />
        <Button type="submit" variant="secondaire" size="compact" className="h-10">
          Chercher
        </Button>
      </form>

      {list.items.length === 0 ? (
        <p className="mt-8 max-w-[60ch] text-texte-doux">
          {status || q
            ? 'Aucun sujet ne correspond à ces critères.'
            : 'Aucun sujet n’a encore été déposé. Commencez par « Déposer un sujet ».'}
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-fiche bg-papier shadow-[0_1px_0_#d6deeb]">
          <table className="w-full min-w-[44rem] text-left text-petit">
            <caption className="sr-only">
              {list.total} sujet{list.total > 1 ? 's' : ''}
            </caption>
            <thead className="border-b border-trait text-texte-doux">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Sujet
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Année
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  État
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Modifié le
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-trait">
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <Link href={`/admin/documents/${item.id}`} className="font-semibold text-encre">
                      {item.title}
                    </Link>
                    <span className="block text-texte-doux">
                      {item.subjectName}, {evalTypeLabel[item.evalType].toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">{item.academicYear}</td>
                  <td className="px-4 py-3">
                    <DocumentStatusPill status={item.status} />
                    {isProcessing(item) && (
                      <span className="mt-1 block text-texte-doux">Fichier en cours d’analyse</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-texte-doux">{formatDate(item.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center gap-6 text-petit">
          {page > 1 && (
            <Link href={href({ page: String(page - 1) })} className="font-semibold text-encre underline">
              Page précédente
            </Link>
          )}
          <span className="text-texte-doux">
            Page {page} sur {pages}
          </span>
          {page < pages && (
            <Link href={href({ page: String(page + 1) })} className="font-semibold text-encre underline">
              Page suivante
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

export default function AdminDocumentsPage({ searchParams }: PageProps) {
  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-titre-2 font-semibold">Sujets</h1>
        <Button asChild>
          <Link href="/admin/documents/nouveau" className="no-underline">
            <Plus aria-hidden />
            Déposer un sujet
          </Link>
        </Button>
      </div>
      <p className="mt-3 mb-6 max-w-[64ch] text-texte">
        Chaque fichier déposé est analysé par l’antivirus, puis son texte est extrait (avec reconnaissance de caractères pour
        les scans et les photos) avant publication.
      </p>
      <Suspense fallback={<p aria-busy="true" className="text-texte-doux">Chargement des sujets…</p>}>
        <AdminPage path="/admin/documents" permission="documents.manage">
          <DocumentList searchParams={searchParams} />
        </AdminPage>
      </Suspense>
    </div>
  );
}
