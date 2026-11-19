import { expectPgError, Fixtures, PG, pool } from './helpers.js';

describe('Structure universitaire', () => {
  const app = pool('app');
  const fx = new Fixtures(app);
  afterAll(() => app.end());

  it('bloque la suppression d’une filière qui a des matières rattachées', async () => {
    const s = await fx.structure();
    await expectPgError(
      app.query(`DELETE FROM programs WHERE id = $1`, [s.programId]),
      PG.foreignKeyViolation,
    );
  });

  it('bloque la suppression d’une matière qui a des documents', async () => {
    const s = await fx.structure();
    const user = await fx.user();
    await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId });
    await app.query(`DELETE FROM subject_offerings WHERE id = $1`, [s.offeringId]);
    await expectPgError(
      app.query(`DELETE FROM subjects WHERE id = $1`, [s.subjectId]),
      PG.foreignKeyViolation,
    );
  });

  it('autorise la suppression d’une filière sans dépendance', async () => {
    const s = await fx.structure();
    await app.query(`DELETE FROM subject_offerings WHERE id = $1`, [s.offeringId]);
    const res = await app.query(`DELETE FROM programs WHERE id = $1`, [s.programId]);
    expect(res.rowCount).toBe(1);
  });

  it('permet d’archiver et de désactiver sans rien supprimer', async () => {
    const s = await fx.structure();
    const res = await app.query(
      `UPDATE programs SET archived_at = now(), is_active = false WHERE id = $1 RETURNING archived_at`,
      [s.programId],
    );
    expect(res.rows[0].archived_at).toBeInstanceOf(Date);
  });

  it('refuse deux filières de même nom (casse ignorée) dans une même faculté', async () => {
    const s = await fx.structure();
    await app.query(
      `INSERT INTO programs (faculty_id, name, slug) VALUES ($1, 'Génie civil', 'genie-civil')`,
      [s.facultyId],
    );
    await expectPgError(
      app.query(
        `INSERT INTO programs (faculty_id, name, slug) VALUES ($1, 'GÉNIE CIVIL', 'genie-civil-2')`,
        [s.facultyId],
      ),
      PG.uniqueViolation,
      'programs_faculty_name_unique',
    );
  });

  it('refuse un identifiant d’URL (slug) mal formé', async () => {
    await expectPgError(
      app.query(
        `INSERT INTO faculties (kind, name, slug) VALUES ('ECOLE', 'École X', 'École X')`,
      ),
      PG.checkViolation,
      'faculties_slug_format',
    );
  });

  it('rattache une même matière à plusieurs filières (tronc commun)', async () => {
    const a = await fx.structure();
    const b = await fx.structure();
    await app.query(
      `INSERT INTO subject_offerings (subject_id, program_id, semester_id) VALUES ($1, $2, $3)`,
      [a.subjectId, b.programId, a.semesterId],
    );
    const { rows } = await app.query(
      `SELECT count(*)::int AS n FROM subject_offerings WHERE subject_id = $1`,
      [a.subjectId],
    );
    expect(rows[0].n).toBe(2);
  });

  it('met à jour updated_at automatiquement', async () => {
    const s = await fx.structure();
    const before = await app.query(`SELECT updated_at FROM faculties WHERE id = $1`, [s.facultyId]);
    await new Promise((r) => setTimeout(r, 10));
    await app.query(`UPDATE faculties SET description = 'x' WHERE id = $1`, [s.facultyId]);
    const after = await app.query(`SELECT updated_at FROM faculties WHERE id = $1`, [s.facultyId]);
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThan(before.rows[0].updated_at.getTime());
  });
});
