import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { UploadForm } from '@/components/admin/documents/upload-form';
import { getStructureSnapshot } from '@/lib/auth';

export const metadata: Metadata = { title: 'Déposer un sujet' };

/** Même limite que l'API (variable UPLOAD_MAX_MB partagée) ; l'API reste seule juge. */
const maxMb = Number(process.env.UPLOAD_MAX_MB) || 25;

async function Form() {
  const structure = await getStructureSnapshot();
  if (structure.offerings.length === 0) {
    return (
      <p className="max-w-[64ch] rounded-doux bg-attention-fond px-4 py-3 text-attention">
        Aucune matière n’est encore rattachée à une filière : un sujet ne peut pas être classé. Commencez par la{' '}
        <Link href="/admin/structure" className="font-semibold text-attention underline">
          structure universitaire
        </Link>
        .
      </p>
    );
  }
  return <UploadForm structure={structure} maxMb={maxMb} />;
}

export default function NewDocumentPage() {
  return (
    <div className="max-w-3xl">
      <p className="text-petit">
        <Link href="/admin/documents" className="text-encre underline">
          Sujets
        </Link>
      </p>
      <h1 className="mt-2 mb-8 text-titre-2 font-semibold">Déposer un sujet</h1>
      <Suspense fallback={<p aria-busy="true" className="text-texte-doux">Chargement du formulaire…</p>}>
        <AdminPage path="/admin/documents/nouveau" permission="documents.manage">
          <Form />
        </AdminPage>
      </Suspense>
    </div>
  );
}
