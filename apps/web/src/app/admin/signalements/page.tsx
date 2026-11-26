import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { ReportActions } from '@/components/admin/reports/report-actions';
import { StatusPill } from '@/components/ui/status';
import { cn } from '@/lib/cn';
import { formatDate, type ReportStatus, reportReasonLabel, reportStatusLabel } from '@/lib/documents';
import { listReports } from '@/lib/documents.server';

export const metadata: Metadata = { title: 'Signalements' };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const tabs: { status?: ReportStatus; label: string }[] = [
  { status: 'OPEN', label: 'Nouveaux' },
  { status: 'IN_PROGRESS', label: 'En cours' },
  { status: 'RESOLVED', label: 'Résolus' },
  { status: 'DISMISSED', label: 'Écartés' },
  { label: 'Tous' },
];

async function Reports({ searchParams }: PageProps) {
  const raw = (await searchParams).statut;
  const value = Array.isArray(raw) ? raw[0] : raw;
  // Par défaut : les signalements à traiter.
  const status = value === 'tous' ? undefined : (tabs.find((t) => t.status === value)?.status ?? 'OPEN');
  const reports = await listReports(status);

  return (
    <>
      <nav aria-label="Filtrer par état" className="flex flex-wrap gap-1 border-b border-trait">
        {tabs.map((tab) => {
          const active = tab.status === status;
          return (
            <Link
              key={tab.label}
              href={`/admin/signalements?statut=${tab.status ?? 'tous'}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-petit font-semibold no-underline',
                active ? 'border-encre text-encre' : 'border-transparent text-texte-doux hover:text-encre',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {reports.length === 0 ? (
        <p className="mt-8 text-texte-doux">
          {status === 'OPEN' ? 'Aucun nouveau signalement.' : 'Aucun signalement dans cette catégorie.'}
        </p>
      ) : (
        <ul className="mt-6 grid gap-4">
          {reports.map((report) => (
            <li key={report.id} className="grid gap-4 rounded-fiche bg-papier p-5 shadow-[0_1px_0_#d6deeb] md:grid-cols-[1fr_20rem]">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-texte">{reportReasonLabel[report.reason]}</span>
                  <StatusPill tone={report.status === 'RESOLVED' ? 'succes' : 'inconnu'}>
                    {reportStatusLabel[report.status]}
                  </StatusPill>
                </p>
                <p className="mt-1 text-petit text-texte-doux">
                  Reçu le {formatDate(report.createdAt)}
                  {report.documentId && report.documentTitle && (
                    <>
                      {' '}
                      pour{' '}
                      <Link href={`/admin/documents/${report.documentId}`} className="text-encre underline">
                        {report.documentTitle}
                      </Link>
                    </>
                  )}
                </p>
                {report.message && (
                  <blockquote className="mt-3 max-w-[64ch] border-l-2 border-trait pl-3 whitespace-pre-line text-texte">
                    {report.message}
                  </blockquote>
                )}
                {report.resolutionNote && (
                  <p className="mt-3 text-petit text-texte">
                    <span className="font-semibold">Note : </span>
                    {report.resolutionNote}
                  </p>
                )}
              </div>
              <ReportActions report={report} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function ReportsPage({ searchParams }: PageProps) {
  return (
    <div className="max-w-5xl">
      <h1 className="text-titre-2 font-semibold">Signalements</h1>
      <p className="mt-3 mb-6 max-w-[64ch] text-texte">
        Erreurs signalées par les visiteurs sur les sujets publiés. Corrigez le sujet depuis sa fiche, puis marquez le
        signalement comme résolu.
      </p>
      <Suspense fallback={<p aria-busy="true" className="text-texte-doux">Chargement des signalements…</p>}>
        <AdminPage path="/admin/signalements" permission="reports.handle">
          <Reports searchParams={searchParams} />
        </AdminPage>
      </Suspense>
    </div>
  );
}
