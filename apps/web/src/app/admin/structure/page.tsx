import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { StructureManager } from '@/components/admin/structure/structure-manager';
import { getStructureSnapshot } from '@/lib/auth';

export const metadata: Metadata = { title: 'Structure universitaire' };

async function StructureData() {
  const snapshot = await getStructureSnapshot();
  return <StructureManager snapshot={snapshot} />;
}

export default function StructurePage() {
  return (
    <div className="max-w-4xl">
      <h1 className="text-titre-2 font-semibold">Structure universitaire</h1>
      <p className="mt-3 mb-8 max-w-[64ch] text-texte">
        Ce que vous enregistrez ici alimente les menus et les filtres du site. Un élément désactivé ou archivé disparaît du
        site sans être supprimé ; la suppression n’est possible que si aucun sujet n’en dépend.
      </p>
      <Suspense fallback={<p aria-busy="true" className="text-texte-doux">Chargement de la structure…</p>}>
        <AdminPage path="/admin/structure" permission="academic.manage">
          <StructureData />
        </AdminPage>
      </Suspense>
    </div>
  );
}
