import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { RefreshButton } from '@/components/admin/refresh-button';
import { ServiceStatus } from '@/components/admin/service-status.server';

export const metadata: Metadata = { title: 'Tableau de bord' };

function ServiceStatusSkeleton() {
  return (
    <div aria-busy="true" aria-label="Vérification de l’état du service" className="space-y-px border-y border-trait">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center justify-between py-5">
          <div className="h-4 w-48 animate-pulse rounded-doux bg-trait" />
          <div className="h-5 w-24 animate-pulse rounded-doux bg-trait" />
        </div>
      ))}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<ServiceStatusSkeleton />}>
      <AdminPage path="/admin">
        <div className="max-w-3xl">
          <h1 className="text-titre-2 font-semibold">Tableau de bord</h1>
          <section aria-labelledby="etat-service" className="mt-8 rounded-fiche bg-papier p-6 shadow-[0_1px_0_#d6deeb]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="etat-service" className="text-titre-4 font-semibold">
                État du service
              </h2>
              <RefreshButton />
            </div>
            <Suspense fallback={<ServiceStatusSkeleton />}>
              <ServiceStatus />
            </Suspense>
          </section>
        </div>
      </AdminPage>
    </Suspense>
  );
}
