import { expectPgError, Fixtures, PG, pool } from './helpers.js';

describe('Documents', () => {
  const app = pool('app');
  const fx = new Fixtures(app);
  let user: string;
  beforeAll(async () => {
    user = await fx.user();
  });
  afterAll(() => app.end());

  const insertDoc = (s: { subjectId: string; semesterId: string }, academicYear: string) =>
    app.query(
      `INSERT INTO documents (title, subject_id, semester_id, academic_year, eval_type, author_id)
       VALUES ('Sujet', $1, $2, $3, 'DEVOIR_SURVEILLE', $4)`,
      [s.subjectId, s.semesterId, academicYear, user],
    );

  it('valide le format de l’année académique', async () => {
    const s = await fx.structure();
    await expect(insertDoc(s, '2024-2025')).resolves.toBeDefined();
    for (const bad of ['2024-2026', '2024/2025', '24-25', 'abcd-efgh']) {
      await expectPgError(insertDoc(s, bad), PG.checkViolation, 'documents_academic_year_format');
    }
  });

  it('interdit de publier un document sans fichier', async () => {
    const s = await fx.structure();
    await expectPgError(
      app.query(
        `INSERT INTO documents (title, subject_id, semester_id, academic_year, eval_type, author_id, status, published_at)
         VALUES ('Sujet', $1, $2, '2024-2025', 'EXAMEN_FINAL', $3, 'PUBLISHED', now())`,
        [s.subjectId, s.semesterId, user],
      ),
      PG.checkViolation,
      'documents_published_complete',
    );
  });

  it('refuse un type de fichier non autorisé', async () => {
    await expectPgError(
      app.query(
        `INSERT INTO files (storage_key, original_filename, mime_type, size_bytes, sha256, uploaded_by)
         VALUES ('x/evil.exe', 'evil.exe', 'application/x-msdownload', 10, repeat('a', 64), $1)`,
        [user],
      ),
      PG.checkViolation,
      'files_mime_allowed',
    );
  });

  it('retrouve les doublons exacts par empreinte SHA-256', async () => {
    const hash = 'b'.repeat(64);
    for (const key of ['dup/1.pdf', 'dup/2.pdf']) {
      await app.query(
        `INSERT INTO files (storage_key, original_filename, mime_type, size_bytes, sha256, uploaded_by)
         VALUES ($1, 'a.pdf', 'application/pdf', 10, $2, $3)`,
        [key, hash, user],
      );
    }
    const { rows } = await app.query(`SELECT count(*)::int AS n FROM files WHERE sha256 = $1`, [hash]);
    expect(rows[0].n).toBe(2);
  });

  describe('Recherche plein texte', () => {
    const search = async (q: string) =>
      (
        await app.query(
          `SELECT id, ts_rank(search_vector, websearch_to_tsquery('fr_unaccent', $1)) AS rank
           FROM documents WHERE search_vector @@ websearch_to_tsquery('fr_unaccent', $1)
           ORDER BY rank DESC`,
          [q],
        )
      ).rows.map((r) => r.id as string);

    it('trouve un document par le texte extrait du PDF, sans accents ni pluriel exact', async () => {
      const s = await fx.structure();
      const { documentId } = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
        extractedText: 'Exercice 3 : calculer les intégrales généralisées suivantes.',
      });
      expect(await search('integrale generalisee')).toContain(documentId);
    });

    it('classe un résultat dans le titre avant un résultat dans le corps', async () => {
      const s = await fx.structure();
      const inBody = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
        title: 'Examen de rattrapage', extractedText: 'thermodynamique appliquée',
      });
      const inTitle = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
        title: 'Thermodynamique appliquée', extractedText: 'exercices',
      });
      const ids = await search('thermodynamique');
      expect(ids.indexOf(inTitle.documentId)).toBeLessThan(ids.indexOf(inBody.documentId));
    });

    it('indexe le texte extrait après coup (OCR terminé)', async () => {
      const s = await fx.structure();
      const { documentId, fileId } = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
      });
      expect(await search('électromagnétisme')).not.toContain(documentId);
      await app.query(`UPDATE files SET extracted_text = 'Problème d''électromagnétisme' WHERE id = $1`, [fileId]);
      expect(await search('electromagnetisme')).toContain(documentId);
    });

    it('suit le renommage d’une matière', async () => {
      const s = await fx.structure();
      const { documentId } = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
      });
      await app.query(`UPDATE subjects SET name = 'Cryptographie avancée' WHERE id = $1`, [s.subjectId]);
      expect(await search('cryptographie')).toContain(documentId);
    });

    it('trouve un sujet de tronc commun par chacune de ses filières', async () => {
      const a = await fx.structure();
      const b = await fx.structure();
      await app.query(`UPDATE programs SET name = 'Biochimie' WHERE id = $1`, [a.programId]);
      await app.query(`UPDATE programs SET name = 'Agronomie' WHERE id = $1`, [b.programId]);
      const { documentId } = await fx.document({
        authorId: user, subjectId: a.subjectId, semesterId: a.semesterId,
      });
      await app.query(
        `INSERT INTO subject_offerings (subject_id, program_id, semester_id) VALUES ($1, $2, $3)`,
        [a.subjectId, b.programId, a.semesterId],
      );
      expect(await search('biochimie')).toContain(documentId);
      expect(await search('agronomie')).toContain(documentId);
    });

    it('ne recalcule pas updated_at quand seul un compteur change', async () => {
      const s = await fx.structure();
      const { documentId } = await fx.document({
        authorId: user, subjectId: s.subjectId, semesterId: s.semesterId,
      });
      const before = (await app.query(`SELECT updated_at FROM documents WHERE id = $1`, [documentId])).rows[0];
      await new Promise((r) => setTimeout(r, 10));
      await app.query(`UPDATE documents SET download_count = download_count + 1 WHERE id = $1`, [documentId]);
      const after = (await app.query(`SELECT updated_at FROM documents WHERE id = $1`, [documentId])).rows[0];
      expect(after.updated_at.getTime()).toBe(before.updated_at.getTime());
    });
  });
});
