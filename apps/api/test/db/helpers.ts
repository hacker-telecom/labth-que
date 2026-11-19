import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';

export const urls = () => inject('db');

export function pool(kind: 'admin' | 'owner' | 'app'): pg.Pool {
  return new pg.Pool({ connectionString: urls()[kind], max: 2 });
}

/** Vérifie qu'une requête échoue avec le code SQLSTATE attendu (et la contrainte, si précisée). */
export async function expectPgError(
  promise: Promise<unknown>,
  code: string,
  constraint?: string,
): Promise<void> {
  let error: (Error & { code?: string; constraint?: string }) | undefined;
  try {
    await promise;
  } catch (e) {
    error = e as typeof error;
  }
  expect(error, `une erreur ${code} était attendue`).toBeDefined();
  expect(error?.code, error?.message).toBe(code);
  if (constraint) expect(error?.constraint).toBe(constraint);
}

export const PG = {
  checkViolation: '23514',
  foreignKeyViolation: '23503',
  uniqueViolation: '23505',
  insufficientPrivilege: '42501',
} as const;

const suffix = () => randomUUID().slice(0, 8);
const sha256 = () => randomBytes(32).toString('hex');

/** Fabrique de données de test, via le rôle applicatif (conditions réelles). */
export class Fixtures {
  constructor(private readonly db: pg.Pool) {}

  async user(): Promise<string> {
    const { rows } = await this.db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       VALUES ($1, 'x', 'Test', 'Utilisateur') RETURNING id`,
      [`test-${suffix()}@exemple.test`],
    );
    return rows[0].id;
  }

  async structure(opts: { subjectName?: string } = {}) {
    const s = suffix();
    const q = async (text: string, values: unknown[]) =>
      (await this.db.query(text, values)).rows[0].id as string;
    const facultyId = await q(
      `INSERT INTO faculties (kind, name, slug) VALUES ('FACULTE', $1, $2) RETURNING id`,
      [`Faculté ${s}`, `fac-${s}`],
    );
    const programId = await q(
      `INSERT INTO programs (faculty_id, name, slug) VALUES ($1, $2, $3) RETURNING id`,
      [facultyId, `Filière ${s}`, `fil-${s}`],
    );
    const levelId = await q(
      `INSERT INTO academic_levels (code, label) VALUES ($1, $2) RETURNING id`,
      [`L-${s}`, `Niveau ${s}`],
    );
    const semesterId = await q(
      `INSERT INTO semesters (level_id, code, label) VALUES ($1, $2, $3) RETURNING id`,
      [levelId, `S-${s}`, `Semestre ${s}`],
    );
    const subjectId = await q(
      `INSERT INTO subjects (name, slug) VALUES ($1, $2) RETURNING id`,
      [opts.subjectName ?? `Matière ${s}`, `mat-${s}`],
    );
    const offeringId = await q(
      `INSERT INTO subject_offerings (subject_id, program_id, semester_id)
       VALUES ($1, $2, $3) RETURNING id`,
      [subjectId, programId, semesterId],
    );
    return { facultyId, programId, levelId, semesterId, subjectId, offeringId };
  }

  async file(uploadedBy: string, extractedText: string | null = null): Promise<string> {
    const { rows } = await this.db.query(
      `INSERT INTO files (storage_key, original_filename, mime_type, size_bytes, sha256, uploaded_by, extracted_text)
       VALUES ($1, 'sujet.pdf', 'application/pdf', 1024, $2, $3, $4) RETURNING id`,
      [`documents/${randomUUID()}.pdf`, sha256(), uploadedBy, extractedText],
    );
    return rows[0].id;
  }

  /** Document avec une version courante ; publié si demandé. */
  async document(opts: {
    authorId: string;
    subjectId: string;
    semesterId: string;
    title?: string;
    extractedText?: string | null;
    published?: boolean;
  }) {
    const { rows } = await this.db.query(
      `INSERT INTO documents (title, subject_id, semester_id, academic_year, eval_type, author_id)
       VALUES ($1, $2, $3, '2024-2025', 'EXAMEN_FINAL', $4) RETURNING id`,
      [opts.title ?? `Sujet ${suffix()}`, opts.subjectId, opts.semesterId, opts.authorId],
    );
    const documentId: string = rows[0].id;
    const fileId = await this.file(opts.authorId, opts.extractedText ?? null);
    const v = await this.db.query(
      `INSERT INTO document_versions (document_id, version_no, file_id, created_by)
       VALUES ($1, 1, $2, $3) RETURNING id`,
      [documentId, fileId, opts.authorId],
    );
    const versionId: string = v.rows[0].id;
    await this.db.query(
      `UPDATE documents SET current_version_id = $2,
         status = CASE WHEN $3 THEN 'PUBLISHED'::publication_status ELSE status END,
         published_at = CASE WHEN $3 THEN now() ELSE NULL END
       WHERE id = $1`,
      [documentId, versionId, opts.published ?? false],
    );
    return { documentId, versionId, fileId };
  }
}
