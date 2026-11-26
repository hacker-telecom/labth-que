import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { getPublicProgram } from '@/lib/academic';

type Params = Promise<{ faculte: string; filiere: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { faculte, filiere } = await params;
  await connection();
  const data = await getPublicProgram(faculte, filiere).catch(() => null);
  return data ? { title: `${data.program.name}, ${data.faculty.name}` } : { title: 'Filière introuvable' };
}

async function ProgramContent({ params }: { params: Params }) {
  const { faculte, filiere } = await params;
  await connection();
  const data = await getPublicProgram(faculte, filiere);
  if (!data) notFound();
  const { faculty, program, levels } = data;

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
          <li aria-current="page">{faculty.name}</li>
        </ol>
      </nav>
      <h1 className="mt-3 text-titre-1 font-semibold">{program.name}</h1>
      {program.description && <p className="mt-4 max-w-[64ch] text-intro text-texte">{program.description}</p>}

      <p className="mt-8">
        <Link href={`/recherche?programId=${program.id}`} className="font-semibold text-encre underline">
          Tous les sujets de la filière {program.name}
        </Link>
      </p>

      {levels.length === 0 ? (
        <p className="mt-10 text-texte-doux">Aucune matière n’est encore rattachée à cette filière.</p>
      ) : (
        <div className="mt-10 grid gap-12">
          {levels.map((level) => (
            <section key={level.id} aria-labelledby={`niveau-${level.id}`}>
              <h2 id={`niveau-${level.id}`} className="text-titre-3 font-semibold">
                {level.label}
              </h2>
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                {level.semesters.map((semester) => (
                  <section key={semester.id} aria-labelledby={`semestre-${semester.id}`} className="border-t-[5px] border-double border-encre pt-3">
                    <h3 id={`semestre-${semester.id}`} className="text-titre-4 font-semibold">
                      {semester.label}
                    </h3>
                    <ul className="mt-2 divide-y divide-trait">
                      {semester.subjects.map((subject) => (
                        <li key={subject.id}>
                          <Link
                            href={`/recherche?programId=${program.id}&subjectId=${subject.id}&semesterId=${semester.id}`}
                            className="flex items-baseline justify-between gap-4 py-2 text-encre no-underline hover:underline"
                          >
                            <span>{subject.name}</span>
                            {subject.code && <span className="shrink-0 text-petit text-texte-doux">{subject.code}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function ProgramSkeleton() {
  return (
    <div aria-busy="true" aria-label="Chargement de la filière" className="space-y-4">
      <div className="h-4 w-56 animate-pulse rounded-doux bg-trait" />
      <div className="h-10 w-2/3 animate-pulse rounded-doux bg-trait" />
      <div className="h-24 w-full animate-pulse rounded-doux bg-brume" />
    </div>
  );
}

export default function ProgramPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 md:py-16">
      <Suspense fallback={<ProgramSkeleton />}>
        <ProgramContent params={params} />
      </Suspense>
    </div>
  );
}
