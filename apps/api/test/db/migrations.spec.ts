import { runMigrations } from '../../src/database/migrate.js';
import { pool, urls } from './helpers.js';

const EXPECTED_TABLES = [
  // Entités minimales du cahier des charges
  'users', 'roles', 'permissions', 'faculties', 'programs', 'academic_levels',
  'semesters', 'subjects', 'documents', 'document_versions', 'corrections',
  'submissions', 'favorites', 'reports', 'notifications', 'downloads',
  'ai_conversations', 'ai_messages', 'document_chunks', 'audit_logs',
  // Tables complémentaires
  'role_permissions', 'user_roles', 'sessions', 'auth_tokens',
  'subject_offerings', 'files', 'correction_revisions', 'submission_events',
  'document_views', 'ai_settings',
];

describe('Migrations', () => {
  const owner = pool('owner');
  afterAll(() => owner.end());

  it('crée toutes les tables attendues sur une base vierge', async () => {
    const { rows } = await owner.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const tables = rows.map((r) => r.table_name);
    for (const t of EXPECTED_TABLES) expect(tables).toContain(t);
    expect(tables).toHaveLength(EXPECTED_TABLES.length);
  });

  it('crée la vue des passages publics', async () => {
    const { rows } = await owner.query(
      `SELECT 1 FROM information_schema.views
       WHERE table_schema = 'public' AND table_name = 'public_document_chunks'`,
    );
    expect(rows).toHaveLength(1);
  });

  it('installe les extensions nécessaires', async () => {
    const { rows } = await owner.query(`SELECT extname FROM pg_extension`);
    const names = rows.map((r) => r.extname);
    for (const e of ['vector', 'unaccent', 'pg_trgm', 'citext']) {
      expect(names).toContain(e);
    }
  });

  it('est idempotente : une seconde exécution ne fait rien', async () => {
    await expect(runMigrations(urls().owner)).resolves.toBeUndefined();
  });

  it('génère des UUID version 7, ordonnés dans le temps', async () => {
    const { rows } = await owner.query(
      `SELECT uuid_generate_v7()::text AS a, pg_sleep(0.005), uuid_generate_v7()::text AS b`,
    );
    const { a, b } = rows[0];
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });

  it('crée les paramètres IA avec l’assistant désactivé par défaut', async () => {
    const { rows } = await owner.query(`SELECT * FROM ai_settings`);
    expect(rows).toHaveLength(1);
    expect(rows[0].assistant_enabled).toBe(false);
    expect(rows[0].generation_enabled).toBe(false);
  });
});
