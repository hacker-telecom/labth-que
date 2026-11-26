import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { createDatabase } from '../../src/database/client.js';
import { seedSystem } from '../../src/database/seeds/system.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { createAdmin } from '../../src/scripts/create-admin.js';
import { Fixtures, pool, urls } from '../db/helpers.js';
import { startApp, TEST_REDIS_URL } from './support/app.js';

const ADMIN = { email: 'admin.e2e@exemple.bf', password: 'Mot-de-passe-administrateur-1', firstName: 'Awa', lastName: 'Ouédraogo' };
const STUDENT = { email: 'etudiant.e2e@exemple.bf', password: 'Mot-de-passe-etudiant-1' };

describe('Authentification et structure universitaire', () => {
  let app: NestExpressApplication;
  let http: ReturnType<NestExpressApplication['getHttpServer']>;
  const db = pool('app');
  const handle = createDatabase(urls().app, { max: 2 });
  const redis = new Redis(TEST_REDIS_URL);

  const loginAs = async (email: string, password: string) => {
    const agent = request.agent(http);
    await agent.post('/api/auth/login').send({ email, password }).expect(200);
    return agent;
  };

  beforeAll(async () => {
    await redis.flushdb();
    await seedSystem(handle.db);
    await createAdmin(handle.db, { ...ADMIN });
    const { rows } = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, status)
       VALUES ($1, $2, 'Issa', 'Sawadogo', 'ACTIVE') RETURNING id`,
      [STUDENT.email, await hashPassword(STUDENT.password)],
    );
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'STUDENT'`, [rows[0].id]);
    app = await startApp();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
    await db.end();
    await handle.pool.end();
    await redis.quit();
  });

  describe('Connexion', () => {
    it('refuse un mauvais mot de passe et une adresse inconnue avec la même réponse', async () => {
      const wrong = await request(http).post('/api/auth/login').send({ email: ADMIN.email, password: 'faux-mot-de-passe' }).expect(401);
      const unknown = await request(http).post('/api/auth/login').send({ email: 'personne@exemple.bf', password: 'faux-mot-de-passe' }).expect(401);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect({ ...wrong.body, requestId: undefined }).toEqual({ ...unknown.body, requestId: undefined });
    });

    it('ouvre une session dans un cookie httpOnly, SameSite=Lax', async () => {
      const res = await request(http).post('/api/auth/login').send({ email: ` ${ADMIN.email.toUpperCase()} `, password: ADMIN.password }).expect(200);
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/^aube_session=[A-Za-z0-9_-]{43};/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');
      expect(res.body.email).toBe(ADMIN.email);
      expect(res.body.roles).toEqual(['ADMIN']);
      expect(res.body.permissions).toContain('academic.manage');
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    });

    it('ne stocke que l’empreinte du jeton, et le mot de passe en Argon2id', async () => {
      const res = await request(http).post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password }).expect(200);
      const token = /aube_session=([^;]+)/.exec(String(res.headers['set-cookie']))?.[1] ?? '';
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM sessions WHERE token_hash = $1`, [token]);
      expect(rows[0].n).toBe(0);
      const user = await db.query(`SELECT password_hash FROM users WHERE email = $1`, [ADMIN.email]);
      expect(user.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    });

    it('/auth/me répond pour une session valide, 401 sinon', async () => {
      const agent = await loginAs(ADMIN.email, ADMIN.password);
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.firstName).toBe('Awa');
      const anonymous = await request(http).get('/api/auth/me').expect(401);
      expect(anonymous.body.message).toBe('Connectez-vous pour continuer.');
    });

    it('la déconnexion révoque la session côté serveur', async () => {
      const agent = await loginAs(ADMIN.email, ADMIN.password);
      const cookie = await agent.get('/api/auth/me').expect(200);
      expect(cookie.status).toBe(200);
      await agent.post('/api/auth/logout').expect(204);
      await agent.get('/api/auth/me').expect(401);
      const { rows } = await db.query(
        `SELECT count(*)::int AS n FROM audit_logs WHERE action = 'auth.logout'`,
      );
      expect(rows[0].n).toBeGreaterThan(0);
    });

    it('suspendre un compte coupe ses sessions ouvertes et bloque la connexion', async () => {
      const email = 'suspendu.e2e@exemple.bf';
      const password = 'Mot-de-passe-suspendu-1';
      await db.query(
        `INSERT INTO users (email, password_hash, first_name, last_name, status) VALUES ($1, $2, 'S', 'U', 'ACTIVE')`,
        [email, await hashPassword(password)],
      );
      const agent = await loginAs(email, password);
      await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE email = $1`, [email]);
      await agent.get('/api/auth/me').expect(401);
      const res = await request(http).post('/api/auth/login').send({ email, password }).expect(403);
      expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
    });

    it('refuse une requête venue d’un autre site (CSRF)', async () => {
      const crossSite = await request(http)
        .post('/api/auth/login')
        .set('Sec-Fetch-Site', 'cross-site')
        .send({ email: ADMIN.email, password: ADMIN.password })
        .expect(403);
      expect(crossSite.body.code).toBe('CROSS_SITE_REQUEST');
      await request(http)
        .post('/api/auth/login')
        .set('Origin', 'https://site-malveillant.example')
        .send({ email: ADMIN.email, password: ADMIN.password })
        .expect(403);
      await request(http)
        .post('/api/auth/login')
        .set('Sec-Fetch-Site', 'same-origin')
        .set('Origin', 'http://localhost:3001')
        .send({ email: ADMIN.email, password: ADMIN.password })
        .expect(200);
    });
  });

  describe('Permissions', () => {
    it('protège l’administration : 401 sans session, 403 sans permission', async () => {
      await request(http).get('/api/admin/academic/structure').expect(401);
      const student = await loginAs(STUDENT.email, STUDENT.password);
      const res = await student.get('/api/admin/academic/structure').expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      await student.post('/api/admin/academic/faculties').send({ kind: 'FACULTE', name: 'Intrusion' }).expect(403);
      const admin = await loginAs(ADMIN.email, ADMIN.password);
      await admin.get('/api/admin/academic/structure').expect(200);
    });
  });

  describe('Structure universitaire', () => {
    let admin: ReturnType<typeof request.agent>;
    beforeAll(async () => {
      admin = await loginAs(ADMIN.email, ADMIN.password);
    });

    const create = async (path: string, body: object) => (await admin.post(`/api/admin/academic/${path}`).send(body).expect(201)).body;

    it('crée une faculté avec un identifiant d’URL lisible, et refuse un doublon de nom', async () => {
      const faculty = await create('faculties', { kind: 'ECOLE', name: 'École supérieure d’Informatique' });
      expect(faculty.slug).toBe('ecole-superieure-d-informatique');
      expect(faculty.isActive).toBe(true);
      const dup = await admin.post('/api/admin/academic/faculties').send({ kind: 'ECOLE', name: 'ÉCOLE SUPÉRIEURE D’INFORMATIQUE' }).expect(409);
      expect(dup.body.code).toBe('DUPLICATE');
      expect(dup.body.details.field).toBe('name');
      expect(dup.body.message).toBe('Une faculté ou école porte déjà ce nom.');
    });

    it('valide les données en français', async () => {
      const res = await admin.post('/api/admin/academic/faculties').send({ name: 'X' }).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.body.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['kind', 'name']));
      await admin.post('/api/admin/academic/inconnu/0195f4a2-8b7c-7d3e-9f10-123456789abc/archive').expect(400);
    });

    it('construit le parcours complet, visible dans les menus publics', async () => {
      const faculty = await create('faculties', { kind: 'FACULTE', name: 'Faculté des sciences et techniques' });
      const program = await create('programs', { facultyId: faculty.id, name: 'Mathématiques appliquées' });
      const level = await create('levels', { code: 'L1', label: 'Licence 1', cycle: 'Licence' });
      const semester = await create('semesters', { levelId: level.id, code: 'S1', label: 'Semestre 1' });
      const subject = await create('subjects', { name: 'Analyse 1', code: 'MAT101' });
      await create('offerings', { subjectId: subject.id, programId: program.id, semesterId: semester.id });

      const dup = await admin.post('/api/admin/academic/offerings').send({ subjectId: subject.id, programId: program.id, semesterId: semester.id }).expect(409);
      expect(dup.body.message).toContain('déjà rattachée');

      const tree = await request(http).get('/api/academic/tree').expect(200);
      const fst = tree.body.faculties.find((f: { id: string }) => f.id === faculty.id);
      expect(fst.programs.map((p: { name: string }) => p.name)).toEqual(['Mathématiques appliquées']);

      const page = await request(http).get(`/api/academic/programs/${faculty.slug}/${program.slug}`).expect(200);
      expect(page.body.levels[0].label).toBe('Licence 1');
      expect(page.body.levels[0].semesters[0].subjects[0]).toMatchObject({ name: 'Analyse 1', code: 'MAT101' });

      // Désactivation : la filière disparaît des menus, sa page aussi.
      await admin.patch(`/api/admin/academic/programs/${program.id}`).send({ isActive: false }).expect(200);
      const hidden = await request(http).get('/api/academic/tree').expect(200);
      expect(hidden.body.faculties.find((f: { id: string }) => f.id === faculty.id).programs).toEqual([]);
      await request(http).get(`/api/academic/programs/${faculty.slug}/${program.slug}`).expect(404);

      // Archivage et restauration de l'établissement.
      await admin.post(`/api/admin/academic/faculties/${faculty.id}/archive`).expect(200);
      const archived = await request(http).get('/api/academic/tree').expect(200);
      expect(archived.body.faculties.some((f: { id: string }) => f.id === faculty.id)).toBe(false);
      const restored = await admin.post(`/api/admin/academic/faculties/${faculty.id}/restore`).expect(200);
      expect(restored.body).toMatchObject({ isActive: true, archivedAt: null });

      // Chaque modification est journalisée, avec l'état avant et après.
      const { rows } = await db.query(
        `SELECT action, before, after FROM audit_logs WHERE target_id = $1 ORDER BY created_at`,
        [program.id],
      );
      expect(rows.map((r) => r.action)).toEqual(['academic.program.create', 'academic.program.update']);
      expect(rows[1].before.isActive).toBe(true);
      expect(rows[1].after.isActive).toBe(false);
    });

    it('bloque la suppression qui orphelinerait des sujets, et l’autorise en tronc commun', async () => {
      const fx = new Fixtures(db);
      const author = await fx.user();
      const faculty = await create('faculties', { kind: 'FACULTE', name: 'Faculté de génie' });
      const civil = await create('programs', { facultyId: faculty.id, name: 'Génie civil' });
      const mines = await create('programs', { facultyId: faculty.id, name: 'Génie minier' });
      const level = await create('levels', { code: 'ING1', label: 'Ingénieur 1' });
      const semester = await create('semesters', { levelId: level.id, code: 'S1', label: 'Semestre 1' });
      const subject = await create('subjects', { name: 'Résistance des matériaux' });
      const offering = await create('offerings', { subjectId: subject.id, programId: civil.id, semesterId: semester.id });
      const { documentId } = await fx.document({ authorId: author, subjectId: subject.id, semesterId: semester.id });

      const facultyImpact = await admin.get(`/api/admin/academic/faculties/${faculty.id}/impact`).expect(200);
      expect(facultyImpact.body).toMatchObject({ canDelete: false, counts: { programs: 2 } });
      const blockedFaculty = await admin.delete(`/api/admin/academic/faculties/${faculty.id}`).expect(409);
      expect(blockedFaculty.body.code).toBe('DELETE_BLOCKED');

      const impact = await admin.get(`/api/admin/academic/programs/${civil.id}/impact`).expect(200);
      expect(impact.body).toMatchObject({ canDelete: false, counts: { offerings: 1, documents: 1, orphanedDocuments: 1 } });
      expect(impact.body.blockingReason).toContain('Archivez-la plutôt');
      await admin.delete(`/api/admin/academic/programs/${civil.id}`).expect(409);
      await admin.delete(`/api/admin/academic/offerings/${offering.id}`).expect(409);

      // La même matière devient tronc commun : le sujet reste classé en génie minier.
      await create('offerings', { subjectId: subject.id, programId: mines.id, semesterId: semester.id });
      const after = await admin.get(`/api/admin/academic/programs/${civil.id}/impact`).expect(200);
      expect(after.body).toMatchObject({ canDelete: true, counts: { documents: 1, orphanedDocuments: 0 } });
      expect(after.body.consequences).toEqual(['1 rattachement de matière sera supprimé.']);
      await admin.delete(`/api/admin/academic/programs/${civil.id}`).expect(204);

      const { rows } = await db.query(`SELECT count(*)::int AS n FROM documents WHERE id = $1`, [documentId]);
      expect(rows[0].n).toBe(1);
      const left = await db.query(`SELECT count(*)::int AS n FROM subject_offerings WHERE program_id = $1`, [civil.id]);
      expect(left.rows[0].n).toBe(0);
      const log = await db.query(`SELECT before FROM audit_logs WHERE action = 'academic.program.delete' AND target_id = $1`, [civil.id]);
      expect(log.rows[0].before.name).toBe('Génie civil');
    });

    it('supprime une matière sans sujet, avec ses rattachements', async () => {
      const faculty = await create('faculties', { kind: 'INSTITUT', name: 'Institut de langues' });
      const program = await create('programs', { facultyId: faculty.id, name: 'Anglais' });
      const level = await create('levels', { code: 'L2-LANG', label: 'Licence 2' });
      const semester = await create('semesters', { levelId: level.id, code: 'S3', label: 'Semestre 3' });
      const subject = await create('subjects', { name: 'Phonétique' });
      await create('offerings', { subjectId: subject.id, programId: program.id, semesterId: semester.id });
      await admin.delete(`/api/admin/academic/subjects/${subject.id}`).expect(204);
      const levelImpact = await admin.get(`/api/admin/academic/levels/${level.id}/impact`).expect(200);
      expect(levelImpact.body).toMatchObject({ canDelete: false, counts: { semesters: 1 } });
      await admin.delete(`/api/admin/academic/semesters/${semester.id}`).expect(204);
      await admin.delete(`/api/admin/academic/levels/${level.id}`).expect(204);
    });
  });
});

describe('Limitation des tentatives de connexion', () => {
  let app: NestExpressApplication;
  const redis = new Redis(TEST_REDIS_URL);
  const handle = createDatabase(urls().app, { max: 1 });

  beforeAll(async () => {
    await redis.flushdb();
    await seedSystem(handle.db);
    await createAdmin(handle.db, { ...ADMIN });
    app = await startApp({ LOGIN_MAX_FAILURES: '3', LOGIN_RATE_LIMIT_PER_IP: '6' });
  });
  afterAll(async () => {
    await app.close();
    await handle.pool.end();
    await redis.quit();
  });

  it('bloque un compte après trop d’échecs, sans bloquer les autres comptes de la même adresse', async () => {
    const http = app.getHttpServer();
    for (let i = 0; i < 3; i++) {
      await request(http).post('/api/auth/login').send({ email: ADMIN.email, password: 'mauvais' }).expect(401);
    }
    const blocked = await request(http).post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password }).expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // Un autre étudiant derrière la même adresse du campus n'est pas pénalisé.
    await request(http).post('/api/auth/login').send({ email: 'autre@exemple.bf', password: 'mauvais' }).expect(401);
  });

  it('applique en plus une limite générale par adresse IP', async () => {
    const http = app.getHttpServer();
    // 5 requêtes déjà faites dans le test précédent ; la 7e dépasse la limite de 6.
    await request(http).post('/api/auth/login').send({ email: 'x@exemple.bf', password: 'mauvais' }).expect(401);
    const res = await request(http).post('/api/auth/login').send({ email: 'y@exemple.bf', password: 'mauvais' }).expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
  });
});
