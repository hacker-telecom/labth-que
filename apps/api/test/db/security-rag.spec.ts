import { expectPgError, Fixtures, PG, pool } from './helpers.js';

const DIM = 1024;
/** Vecteur unitaire orienté sur l'axe `axis` (similarité cosinus facile à prévoir). */
const axisVector = (axis: number) =>
  `[${Array.from({ length: DIM }, (_, i) => (i === axis ? 1 : 0)).join(',')}]`;

describe('Sécurité de la base', () => {
  const app = pool('app');
  const owner = pool('owner');
  const fx = new Fixtures(app);
  let user: string;
  beforeAll(async () => {
    user = await fx.user();
  });
  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  describe('Journal d’audit en ajout seul', () => {
    let logId: string;
    beforeAll(async () => {
      const { rows } = await app.query(
        `INSERT INTO audit_logs (actor_id, action, target_type) VALUES ($1, 'program.delete', 'program') RETURNING id`,
        [user],
      );
      logId = rows[0].id;
    });

    it('le rôle applicatif peut écrire et lire', async () => {
      const { rows } = await app.query(`SELECT action FROM audit_logs WHERE id = $1`, [logId]);
      expect(rows[0].action).toBe('program.delete');
    });

    it('le rôle applicatif ne peut ni modifier ni supprimer', async () => {
      await expectPgError(app.query(`UPDATE audit_logs SET action = 'x' WHERE id = $1`, [logId]), PG.insufficientPrivilege);
      await expectPgError(app.query(`DELETE FROM audit_logs WHERE id = $1`, [logId]), PG.insufficientPrivilege);
    });

    it('même le propriétaire du schéma est bloqué par le trigger', async () => {
      await expectPgError(owner.query(`UPDATE audit_logs SET action = 'x' WHERE id = $1`, [logId]), PG.insufficientPrivilege);
      await expectPgError(owner.query(`DELETE FROM audit_logs WHERE id = $1`, [logId]), PG.insufficientPrivilege);
      await expectPgError(owner.query(`TRUNCATE audit_logs`), PG.insufficientPrivilege);
    });

    it('un utilisateur présent dans le journal ne peut pas être supprimé physiquement', async () => {
      await expectPgError(app.query(`DELETE FROM users WHERE id = $1`, [user]), PG.foreignKeyViolation);
    });
  });

  describe('Privilèges du rôle applicatif', () => {
    it('ne peut pas créer de table', async () => {
      await expectPgError(app.query(`CREATE TABLE intrus (id int)`), PG.insufficientPrivilege);
    });

    it('ne peut pas supprimer la ligne des paramètres IA', async () => {
      await expectPgError(app.query(`DELETE FROM ai_settings`), PG.insufficientPrivilege);
    });

    it('ne peut pas écrire dans la vue des passages publics (vue non modifiable)', async () => {
      // 55000 : la vue (avec jointures) n'est pas modifiable, quels que soient les droits.
      await expectPgError(app.query(`DELETE FROM public_document_chunks`), '55000');
    });
  });

  describe('Passages accessibles à l’assistant public', () => {
    it('n’expose que les passages des documents publiés, version courante, hors corrigés IA', async () => {
      const s = await fx.structure();
      const published = await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId, published: true });
      const draft = await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId, published: false });

      // Ancienne version du document publié (remplacée par une v2).
      const oldVersionId = published.versionId;
      const newFile = await fx.file(user);
      const v2 = (
        await app.query(
          `INSERT INTO document_versions (document_id, version_no, file_id, created_by) VALUES ($1, 2, $2, $3) RETURNING id`,
          [published.documentId, newFile, user],
        )
      ).rows[0].id;
      await app.query(`UPDATE documents SET current_version_id = $2 WHERE id = $1`, [published.documentId, v2]);

      const correction = async (category: string, status: string) =>
        (
          await app.query(
            `INSERT INTO corrections (document_id, category, title, content_md, author_id, status, published_at, ai_model)
             VALUES ($1, $2::correction_category, 'C', 'x', $3, $4::publication_status,
                     CASE WHEN $4::publication_status = 'PUBLISHED' THEN now() END,
                     CASE WHEN $2::correction_category = 'IA' THEN 'modele-x' END) RETURNING id`,
            [published.documentId, category, user, status],
          )
        ).rows[0].id as string;
      const official = await correction('OFFICIELLE', 'PUBLISHED');
      const aiPublished = await correction('IA', 'PUBLISHED');
      const communityPending = await correction('COMMUNAUTAIRE', 'PENDING_REVIEW');

      const chunk = async (documentId: string, source: { versionId?: string; correctionId?: string }, label: string, axis: number) =>
        app.query(
          `INSERT INTO document_chunks (document_id, document_version_id, correction_id, chunk_no, content, embedding, embedding_model)
           VALUES ($1, $2, $3, 1, $4, $5, 'test')`,
          [documentId, source.versionId ?? null, source.correctionId ?? null, label, axisVector(axis)],
        );
      await chunk(published.documentId, { versionId: v2 }, 'OK version courante', 1);
      await chunk(published.documentId, { versionId: oldVersionId }, 'KO ancienne version', 2);
      await chunk(draft.documentId, { versionId: draft.versionId }, 'KO document non publié', 3);
      await chunk(published.documentId, { correctionId: official }, 'OK corrigé officiel', 4);
      await chunk(published.documentId, { correctionId: aiPublished }, 'KO corrigé IA', 5);
      await chunk(published.documentId, { correctionId: communityPending }, 'KO corrigé non validé', 6);

      const { rows } = await app.query(
        `SELECT content FROM public_document_chunks WHERE document_id = ANY($1) ORDER BY content`,
        [[published.documentId, draft.documentId]],
      );
      expect(rows.map((r) => r.content)).toEqual(['OK corrigé officiel', 'OK version courante']);

      // Archiver le document retire tous ses passages.
      await app.query(
        `UPDATE documents SET status = 'ARCHIVED', archived_at = now() WHERE id = $1`,
        [published.documentId],
      );
      const after = await app.query(`SELECT 1 FROM public_document_chunks WHERE document_id = $1`, [published.documentId]);
      expect(after.rows).toHaveLength(0);
    });

    it('classe les passages par similarité cosinus', async () => {
      const s = await fx.structure();
      const d = await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId, published: true });
      const near = `[${Array.from({ length: DIM }, (_, i) => (i === 10 ? 0.9 : i === 11 ? 0.1 : 0)).join(',')}]`;
      const far = axisVector(500);
      for (const [n, v, label] of [[1, near, 'proche'], [2, far, 'éloigné']] as const) {
        await app.query(
          `INSERT INTO document_chunks (document_id, document_version_id, chunk_no, content, embedding, embedding_model)
           VALUES ($1, $2, $3, $4, $5, 'test')`,
          [d.documentId, d.versionId, n, label, v],
        );
      }
      const { rows } = await app.query(
        `SELECT content, 1 - (embedding <=> $2) AS similarity
         FROM public_document_chunks WHERE document_id = $1
         ORDER BY embedding <=> $2 LIMIT 2`,
        [d.documentId, axisVector(10)],
      );
      expect(rows[0].content).toBe('proche');
      expect(Number(rows[0].similarity)).toBeGreaterThan(0.9);
      expect(rows[1].content).toBe('éloigné');
    });

    it('refuse un vecteur de mauvaise dimension', async () => {
      const s = await fx.structure();
      const d = await fx.document({ authorId: user, subjectId: s.subjectId, semesterId: s.semesterId });
      await expect(
        app.query(
          `INSERT INTO document_chunks (document_id, document_version_id, chunk_no, content, embedding, embedding_model)
           VALUES ($1, $2, 1, 'x', '[1,2,3]', 'test')`,
          [d.documentId, d.versionId],
        ),
      ).rejects.toThrow(/expected 1024 dimensions/);
    });
  });
});
