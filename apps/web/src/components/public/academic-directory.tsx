import Link from 'next/link';
import { connection } from 'next/server';
import { facultyKindLabel, getAcademicTree } from '@/lib/academic';

/**
 * Établissements et filières publiés. Lu à l'exécution (jamais au build),
 * depuis un cache partagé que l'administration invalide à chaque modification.
 */
export async function AcademicDirectory() {
  await connection();
  let tree: Awaited<ReturnType<typeof getAcademicTree>>;
  try {
    tree = await getAcademicTree();
  } catch {
    return (
      <p role="alert" className="rounded-doux bg-erreur-fond px-4 py-3 text-erreur">
        La liste des filières ne peut pas être affichée pour le moment. Réessayez dans quelques instants.
      </p>
    );
  }

  const faculties = tree.faculties.filter((f) => f.programs.length > 0);
  if (faculties.length === 0) {
    return (
      <p className="max-w-[60ch] border-l-2 border-trait pl-4 text-texte-doux">
        Les filières apparaîtront ici dès que l’administration les aura enregistrées.
      </p>
    );
  }

  return (
    <div className="grid gap-10 md:grid-cols-2">
      {faculties.map((faculty) => (
        <section key={faculty.id} aria-labelledby={`etab-${faculty.slug}`}>
          <h3 id={`etab-${faculty.slug}`} className="text-titre-4 font-semibold">
            {faculty.name}
          </h3>
          <p className="text-petit text-texte-doux">
            {facultyKindLabel[faculty.kind]}
            {faculty.shortName ? `, ${faculty.shortName}` : ''}
          </p>
          <ul className="mt-3 divide-y divide-trait border-y border-trait">
            {faculty.programs.map((program) => (
              <li key={program.id}>
                <Link
                  href={`/etablissements/${faculty.slug}/${program.slug}`}
                  className="flex items-baseline justify-between gap-4 py-2.5 text-encre no-underline hover:underline"
                >
                  <span className="font-semibold">{program.name}</span>
                  {program.code && <span className="shrink-0 text-petit text-texte-doux">{program.code}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
