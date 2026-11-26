import Link from 'next/link';
import { type DocumentSummary, documentPath, evalTypeLabel, formatDuration, formatLabel, splitExcerpt } from '@/lib/documents';

/** Extrait de recherche : les termes trouvés sont surlignés, le reste reste du texte brut. */
export function Excerpt({ excerpt }: { excerpt: string }) {
  // Clé de chaque fragment : sa position dans l'extrait (stable d'un rendu à l'autre).
  const fragments = splitExcerpt(excerpt.replace(/\s+/g, ' '));
  const parts = fragments.map((part, i) => ({
    ...part,
    key: fragments.slice(0, i).reduce((sum, p) => sum + p.text.length + (p.match ? 4 : 0), 0),
  }));
  return (
    <p className="mt-2 max-w-[72ch] text-petit text-texte-doux">
      …
      {parts.map((part) =>
        part.match ? (
          <mark key={part.key} className="rounded-fiche bg-attention-fond px-0.5 text-texte">
            {part.text}
          </mark>
        ) : (
          <span key={part.key}>{part.text}</span>
        ),
      )}
      …
    </p>
  );
}

/**
 * Un sujet dans une liste : son titre et sa cote (matière, niveau, semestre,
 * filières), comme la tranche d'un dossier d'archive.
 */
export function DocumentResult({ doc }: { doc: DocumentSummary }) {
  const programs = doc.programs.map((p) => p.name).join(', ');
  return (
    <article className="grid gap-x-6 gap-y-1 border-b border-trait py-5 sm:grid-cols-[7.5rem_1fr]">
      <p className="font-serif text-titre-4 text-encre tabular-nums sm:pt-0.5">{doc.academicYear}</p>
      <div className="min-w-0">
        <h3 className="font-serif text-titre-4 font-semibold">
          <Link href={documentPath(doc.id)} className="text-encre no-underline hover:underline">
            {doc.title}
          </Link>
        </h3>
        <p className="mt-1 text-petit text-texte">
          <span className="font-semibold">{doc.subject.name}</span>, {doc.level.label}, {doc.semester.label}
          {programs && <span className="text-texte-doux"> — {programs}</span>}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-petit text-texte-doux">
          <span>{evalTypeLabel[doc.evalType]}</span>
          {doc.durationMinutes && <span>Durée : {formatDuration(doc.durationMinutes)}</span>}
          {doc.teacherName && <span>{doc.teacherName}</span>}
          {doc.file && (
            <span>
              {formatLabel(doc.file.mimeType)}
              {doc.file.pageCount ? `, ${doc.file.pageCount} page${doc.file.pageCount > 1 ? 's' : ''}` : ''}
            </span>
          )}
        </p>
        {doc.excerpt && <Excerpt excerpt={doc.excerpt} />}
      </div>
    </article>
  );
}
