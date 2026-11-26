import { ChevronRight } from 'lucide-react';
import { Suspense } from 'react';
import { ArchiveSheet } from '@/components/archive/archive-sheet';
import {
  CorrectionBadge,
  type CorrectionCategory,
  correctionCategories,
} from '@/components/archive/correction-badge';
import { DocumentResult } from '@/components/documents/document-result';
import { SearchForm } from '@/components/documents/search-form';
import { AcademicDirectory } from '@/components/public/academic-directory';
import { connection } from 'next/server';
import Link from 'next/link';
import { searchDocuments } from '@/lib/documents.server';

const classificationPath = [
  { name: 'Faculté ou école', hint: 'l’établissement qui organise l’enseignement' },
  { name: 'Filière', hint: 'votre parcours' },
  { name: 'Niveau', hint: 'L1, L2, M1…' },
  { name: 'Semestre', hint: 'la période de l’épreuve' },
  { name: 'Matière', hint: 'le cours évalué' },
];

const categoryOrder: CorrectionCategory[] = ['OFFICIELLE', 'VALIDEE_ENSEIGNANT', 'COMMUNAUTAIRE', 'IA'];

/** Derniers sujets mis en ligne. Section absente tant qu'aucun sujet n'est publié. */
async function LatestDocuments() {
  await connection();
  const result = await searchDocuments({ pageSize: 5 }).catch(() => null);
  if (!result?.ok || result.data.items.length === 0) return null;
  return (
    <section aria-labelledby="derniers" className="mx-auto max-w-6xl px-5 pt-14 sm:px-8 md:pt-16">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="derniers" className="text-titre-2 font-semibold">
          Derniers sujets mis en ligne
        </h2>
        <Link href="/recherche" className="font-semibold text-encre underline">
          Voir tous les sujets ({result.data.total.toLocaleString('fr-FR')})
        </Link>
      </div>
      <div className="mt-4 border-t border-trait">
        {result.data.items.map((doc) => (
          <DocumentResult key={doc.id} doc={doc} />
        ))}
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <section className="border-b border-trait">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <h1 className="text-titre-1 font-semibold md:text-affiche">
              Les anciens sujets de l’Université Aube Nouvelle, rangés comme dans une archive.
            </h1>
            <p className="mt-6 max-w-[58ch] text-intro text-texte">
              Devoirs surveillés, examens, rattrapages, travaux pratiques et travaux dirigés des années précédentes, classés
              par filière, niveau, semestre et matière, avec leurs corrigés.
            </p>
            <div className="mt-8 max-w-xl">
              <SearchForm values={{}} compact />
            </div>
          </div>
          <ArchiveSheet
            className="mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end"
            institution="Université Aube Nouvelle"
            illustrationLabel="Fiche d’archive vierge : chaque sujet est classé par faculté, filière, niveau, semestre, matière, année académique, type d’épreuve et durée."
            fields={[
              { label: 'Année académique' },
              { label: 'Faculté ou école' },
              { label: 'Filière' },
              { label: 'Niveau', half: true },
              { label: 'Semestre', half: true },
              { label: 'Matière' },
              { label: 'Épreuve', half: true },
              { label: 'Durée', half: true },
            ]}
          />
        </div>
      </section>

      <Suspense>
        <LatestDocuments />
      </Suspense>

      <section aria-labelledby="filieres" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-16">
        <h2 id="filieres" className="text-titre-2 font-semibold">
          Parcourir les filières
        </h2>
        <p className="mt-3 mb-8 max-w-[60ch] text-texte-doux">
          Choisissez votre filière pour voir ses niveaux, ses semestres et ses matières.
        </p>
        <Suspense fallback={<p aria-busy="true" className="text-texte-doux">Chargement des filières…</p>}>
          <AcademicDirectory />
        </Suspense>
      </section>

      <section aria-labelledby="classement" className="border-t border-trait">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-16">
        <h2 id="classement" className="text-titre-2 font-semibold">
          Retrouver un sujet en suivant votre parcours
        </h2>
        <p className="mt-3 max-w-[60ch] text-texte-doux">
          Les sujets sont rangés selon la structure de l’université, telle que l’administration la tient à jour.
        </p>
        <ol className="mt-8 flex flex-col gap-3 md:flex-row md:items-stretch md:gap-0">
          {classificationPath.map((step, index) => (
            <li key={step.name} className="flex items-center md:flex-1">
              <div className="flex-1 border-l-2 border-encre bg-brume px-4 py-3 md:h-full">
                <p className="font-serif text-titre-4 font-semibold text-encre">{step.name}</p>
                <p className="mt-0.5 text-petit text-texte-doux">{step.hint}</p>
              </div>
              {index < classificationPath.length - 1 && (
                <ChevronRight aria-hidden className="mx-1 hidden size-5 shrink-0 text-texte-doux md:block" />
              )}
            </li>
          ))}
        </ol>
        </div>
      </section>

      <section aria-labelledby="corriges" className="border-t border-trait bg-brume">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1fr_1.4fr] md:py-16">
          <div>
            <h2 id="corriges" className="text-titre-2 font-semibold">
              Savoir d’où vient chaque corrigé
            </h2>
            <p className="mt-3 max-w-[48ch] text-texte-doux">
              Un même sujet peut avoir plusieurs corrigés. Chacun porte sa provenance, pour que vous sachiez quel crédit lui
              accorder.
            </p>
          </div>
          <dl className="grid gap-5">
            {categoryOrder.map((category) => (
              <div key={category} className="grid gap-1.5">
                <dt>
                  <CorrectionBadge category={category} />
                </dt>
                <dd className="max-w-[60ch] text-texte">{correctionCategories[category].description}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="contribuer" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-16">
        <h2 id="contribuer" className="text-titre-2 font-semibold">
          Contribuer à l’archive
        </h2>
        <p className="mt-3 max-w-[64ch] text-texte">
          La consultation est libre, sans compte. Pour proposer un sujet ou un corrigé, il faudra un compte : chaque dépôt est
          vérifié par l’administration (fichier, filière, matière, année, doublons) avant d’être publié.
        </p>
      </section>
    </>
  );
}
