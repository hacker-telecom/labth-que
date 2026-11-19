import { createDatabase } from '../../src/database/client.js';
import { removeDemo, seedDemo } from '../../src/database/seeds/demo.js';
import { seedSystem } from '../../src/database/seeds/system.js';
import { PERMISSIONS } from '../../src/modules/rbac/permissions.js';
import { Fixtures, pool, urls } from './helpers.js';

describe('Données initiales', () => {
  const handle = createDatabase(urls().app, { max: 2 });
  const app = pool('app');
  afterAll(async () => {
    await handle.pool.end();
    await app.end();
  });

  const rolePermissionCount = async (code: string) =>
    (
      await app.query(
        `SELECT count(*)::int AS n FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.code = $1`,
        [code],
      )
    ).rows[0].n as number;

  describe('Rôles et permissions (données système)', () => {
    it('crée les quatre rôles système, l’administrateur ayant toutes les permissions', async () => {
      await seedSystem(handle.db);
      const { rows } = await app.query(`SELECT code FROM roles WHERE is_system ORDER BY code`);
      expect(rows.map((r) => r.code)).toEqual(['ADMIN', 'MODERATOR', 'STUDENT', 'TEACHER']);
      expect(await rolePermissionCount('ADMIN')).toBe(Object.keys(PERMISSIONS).length);
      expect(await rolePermissionCount('STUDENT')).toBe(3);
    });

    it('est idempotent et rétablit les permissions des rôles système', async () => {
      await app.query(
        `DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = 'ADMIN')`,
      );
      await seedSystem(handle.db);
      await seedSystem(handle.db);
      expect(await rolePermissionCount('ADMIN')).toBe(Object.keys(PERMISSIONS).length);
      const { rows } = await app.query(`SELECT count(*)::int AS n FROM permissions`);
      expect(rows[0].n).toBe(Object.keys(PERMISSIONS).length);
    });

    it('ne touche pas aux rôles personnalisés', async () => {
      const { rows } = await app.query(
        `INSERT INTO roles (code, label) VALUES ('BIBLIOTHECAIRE', 'Bibliothécaire') RETURNING id`,
      );
      await app.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT $1, id FROM permissions WHERE code = 'documents.manage'`,
        [rows[0].id],
      );
      await seedSystem(handle.db);
      expect(await rolePermissionCount('BIBLIOTHECAIRE')).toBe(1);
    });
  });

  describe('Données de démonstration', () => {
    it('sont toutes marquées [DÉMO] et ne sont chargées qu’une fois', async () => {
      expect(await seedDemo(handle.db)).toBe(true);
      expect(await seedDemo(handle.db)).toBe(false);
      const { rows } = await app.query(`
        SELECT name AS label FROM faculties WHERE slug LIKE 'demo-%'
        UNION ALL SELECT name FROM programs WHERE slug LIKE 'demo-%'
        UNION ALL SELECT label FROM academic_levels WHERE code LIKE 'DEMO-%'
        UNION ALL SELECT label FROM semesters WHERE code LIKE 'DEMO-%'
        UNION ALL SELECT name FROM subjects WHERE slug LIKE 'demo-%'`);
      expect(rows.length).toBe(2 + 3 + 2 + 3 + 4);
      for (const r of rows) expect(r.label).toMatch(/^\[DÉMO\] /);
    });

    it('refuse la suppression si de vraies données en dépendent, sans rien supprimer', async () => {
      const fx = new Fixtures(app);
      const user = await fx.user();
      const { rows } = await app.query(
        `SELECT o.subject_id, o.semester_id FROM subject_offerings o
         JOIN subjects s ON s.id = o.subject_id WHERE s.slug = 'demo-analyse-1' LIMIT 1`,
      );
      const { documentId } = await fx.document({
        authorId: user, subjectId: rows[0].subject_id, semesterId: rows[0].semester_id,
      });
      await expect(removeDemo(handle.db)).rejects.toThrow();
      const still = await app.query(`SELECT count(*)::int AS n FROM faculties WHERE slug LIKE 'demo-%'`);
      expect(still.rows[0].n).toBe(2);

      // Une fois le document réel retiré, la démo se supprime entièrement.
      await app.query(`UPDATE documents SET current_version_id = NULL WHERE id = $1`, [documentId]);
      await app.query(`DELETE FROM documents WHERE id = $1`, [documentId]);
      await removeDemo(handle.db);
      const left = await app.query(`
        SELECT (SELECT count(*) FROM faculties WHERE slug LIKE 'demo-%')
             + (SELECT count(*) FROM subjects WHERE slug LIKE 'demo-%')
             + (SELECT count(*) FROM academic_levels WHERE code LIKE 'DEMO-%') AS n`);
      expect(Number(left.rows[0].n)).toBe(0);
    });
  });
});
