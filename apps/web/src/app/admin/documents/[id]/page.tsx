import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AdminPage } from '@/components/admin/admin-page';
import { DocumentManager } from '@/components/admin/documents/document-manager';
import { getAdminDocument } from '@/lib/documents.server';

export const metadata: Metadata = { title: 'Fiche du sujet' };

type Params = Promise<{ id: string }>;

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const doc = await getAdminDocument(id);
  if (!doc) notFound();
  return (
    <>
      <h1 className="mt-2 mb-6 text-titre-2 font-semibold">{doc.title}</h1>
      <DocumentManager doc={doc} />
    </>
  );
}

export default function AdminDocumentPage({ params }: { params: Params }) {
  return (
    <div className="max-w-4xl">
      <p className="text-petit">
        <Link href="/admin/documents" className="text-encre underline">
          Sujets
        </Link>
      </p>
      <Suspense fallback={<p aria-busy="true" className="mt-4 text-texte-doux">Chargement du sujet…</p>}>
        <AdminPage path="/admin/documents" permission="documents.manage">
          <Content params={params} />
        </AdminPage>
      </Suspense>
    </div>
  );
}
