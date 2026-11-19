import { expectPgError, Fixtures, PG, pool } from './helpers.js';

describe('Corrigés et modération', () => {
  const app = pool('app');
  const fx = new Fixtures(app);
  let user: string;
  let documentId: string;

  beforeAll(async () => {
    user = await fx.user();
    const s = await fx.structure();
    ({ documentId } = await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId }));
  });
  afterAll(() => app.end());

  const correction = async (category: string, aiModel: string | null = null) =>
    (
      await app.query(
        `INSERT INTO corrections (document_id, category, title, content_md, author_id, ai_model)
         VALUES ($1, $2, 'Corrigé', '$$x^2$$', $3, $4) RETURNING id`,
        [documentId, category, user, aiModel],
      )
    ).rows[0].id as string;

  describe('Corrigés IA', () => {
    it('exige le nom du modèle pour un corrigé IA, et seulement pour lui', async () => {
      await expectPgError(correction('IA'), PG.checkViolation, 'corrections_ai_model_iff_ai');
      await expectPgError(correction('COMMUNAUTAIRE', 'modele-x'), PG.checkViolation, 'corrections_ai_model_iff_ai');
    });

    it('interdit de reclasser un corrigé IA en corrigé officiel', async () => {
      const id = await correction('IA', 'modele-x');
      await expectPgError(
        app.query(`UPDATE corrections SET category = 'OFFICIELLE', ai_model = NULL WHERE id = $1`, [id]),
        PG.checkViolation,
        'corrections_category_guard',
      );
    });

    it('interdit de faire passer un corrigé humain pour un corrigé IA', async () => {
      const id = await correction('COMMUNAUTAIRE');
      await expectPgError(
        app.query(`UPDATE corrections SET category = 'IA', ai_model = 'x' WHERE id = $1`, [id]),
        PG.checkViolation,
        'corrections_category_guard',
      );
    });

    it('autorise la validation enseignante d’un corrigé communautaire', async () => {
      const id = await correction('COMMUNAUTAIRE');
      const res = await app.query(
        `UPDATE corrections SET category = 'VALIDEE_ENSEIGNANT', validated_by = $2, validated_at = now()
         WHERE id = $1`,
        [id, user],
      );
      expect(res.rowCount).toBe(1);
    });

    it('exige un contenu (texte ou fichier joint)', async () => {
      await expectPgError(
        app.query(
          `INSERT INTO corrections (document_id, category, title, author_id) VALUES ($1, 'COMMUNAUTAIRE', 'Vide', $2)`,
          [documentId, user],
        ),
        PG.checkViolation,
        'corrections_has_content',
      );
    });
  });

  describe('Workflow de modération', () => {
    const newDocument = async () => {
      const s = await fx.structure();
      return (await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId })).documentId;
    };
    const submit = async (docId: string, status = 'SUBMITTED') =>
      (
        await app.query(
          `INSERT INTO submissions (kind, document_id, submitted_by, status) VALUES ('DOCUMENT', $1, $2, $3) RETURNING id`,
          [docId, user, status],
        )
      ).rows[0].id as string;
    const setStatus = (id: string, status: string, note: string | null = null) =>
      app.query(`UPDATE submissions SET status = $2, review_note = coalesce($3, review_note) WHERE id = $1`, [id, status, note]);

    it('refuse de créer une contribution déjà validée', async () => {
      await expectPgError(submit(await newDocument(), 'APPROVED'), PG.checkViolation, 'submissions_transition_guard');
    });

    it('refuse une transition interdite (brouillon vers validé)', async () => {
      const id = await submit(await newDocument(), 'DRAFT');
      await expectPgError(setStatus(id, 'APPROVED'), PG.checkViolation, 'submissions_transition_guard');
    });

    it('accepte le parcours complet avec demande de correction', async () => {
      const id = await submit(await newDocument());
      await setStatus(id, 'IN_REVIEW');
      await setStatus(id, 'CHANGES_REQUESTED', 'Préciser l’année de passage');
      await setStatus(id, 'SUBMITTED');
      await setStatus(id, 'IN_REVIEW');
      await setStatus(id, 'APPROVED');
      const { rows } = await app.query(`SELECT status FROM submissions WHERE id = $1`, [id]);
      expect(rows[0].status).toBe('APPROVED');
    });

    it('rend l’état archivé définitif', async () => {
      const id = await submit(await newDocument());
      await setStatus(id, 'ARCHIVED');
      await expectPgError(setStatus(id, 'SUBMITTED'), PG.checkViolation, 'submissions_transition_guard');
    });

    it('exige un motif pour un refus', async () => {
      const id = await submit(await newDocument());
      await expectPgError(setStatus(id, 'REJECTED'), PG.checkViolation, 'submissions_decision_has_note');
      await expect(setStatus(id, 'REJECTED', 'Document illisible')).resolves.toBeDefined();
    });

    it('n’autorise qu’une contribution ouverte par document', async () => {
      const docId = await newDocument();
      await submit(docId);
      await expectPgError(submit(docId), PG.uniqueViolation, 'submissions_open_document_unique');
    });

    it('vérifie la cohérence entre le type et la cible', async () => {
      await expectPgError(
        app.query(
          `INSERT INTO submissions (kind, document_id, submitted_by) VALUES ('CORRECTION', $1, $2)`,
          [await newDocument(), user],
        ),
        PG.checkViolation,
        'submissions_target_matches_kind',
      );
    });
  });
});
