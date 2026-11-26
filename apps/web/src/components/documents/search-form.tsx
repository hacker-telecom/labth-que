import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import type { getAcademicTree } from "@/lib/academic";
import { evalTypeLabel, evalTypes, recentAcademicYears } from "@/lib/documents";

type Tree = Awaited<ReturnType<typeof getAcademicTree>>;

export interface SearchValues {
  q?: string;
  programId?: string;
  evalType?: string;
  academicYear?: string;
  subjectId?: string;
  semesterId?: string;
}

/**
 * Formulaire de recherche : un simple formulaire GET. Il fonctionne sans
 * JavaScript et l'adresse obtenue peut être partagée ou mise en favori.
 */
export function SearchForm({
  values,
  tree,
  compact = false,
}: {
  values: SearchValues;
  tree?: Tree;
  compact?: boolean;
}) {
  const faculties = tree?.faculties.filter((f) => f.programs.length > 0) ?? [];
  return (
    <search>
      <form action="/recherche" method="get" className="grid gap-4">
        <div className="flex gap-2">
          <label htmlFor="recherche-q" className="sr-only">
            Mots-clés
          </label>
          <input
            id="recherche-q"
            name="q"
            type="search"
            defaultValue={values.q}
            maxLength={200}
            placeholder="Matière, notion, titre… ex. intégrales, bilan, loi binomiale"
            className="h-12 min-w-0 flex-1 rounded-doux border border-encre bg-papier px-4 text-corps text-texte placeholder:text-texte-doux/80 focus-visible:border-encre"
          />
          <Button type="submit" className="h-12 px-6">
            <Search aria-hidden />
            Rechercher
          </Button>
        </div>
        {!compact && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-petit font-semibold text-texte">
              Filière
              <Select name="programId" defaultValue={values.programId ?? ""}>
                <option value="">Toutes les filières</option>
                {faculties.map((faculty) => (
                  <optgroup key={faculty.id} label={faculty.name}>
                    {faculty.programs.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </label>
            <label className="grid gap-1 text-petit font-semibold text-texte">
              Type d’épreuve
              <Select name="evalType" defaultValue={values.evalType ?? ""}>
                <option value="">Tous les types</option>
                {evalTypes.map((type) => (
                  <option key={type} value={type}>
                    {evalTypeLabel[type]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1 text-petit font-semibold text-texte">
              Année universitaire
              <Select
                name="academicYear"
                defaultValue={values.academicYear ?? ""}
              >
                <option value="">Toutes les années</option>
                {recentAcademicYears().map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        )}
        {/* Filtres venus d'une page de filière : conservés lors d'une nouvelle recherche. */}
        {values.subjectId && (
          <input type="hidden" name="subjectId" value={values.subjectId} />
        )}
        {values.semesterId && (
          <input type="hidden" name="semesterId" value={values.semesterId} />
        )}
      </form>
    </search>
  );
}
