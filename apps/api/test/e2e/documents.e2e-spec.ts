import { readFileSync } from 'node:fs';
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { inject } from 'vitest';
import { createDatabase } from '../../src/database/client.js';
import { seedSystem } from '../../src/database/seeds/system.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { createAdmin } from '../../src/scripts/create-admin.js';
import { pool, urls } from '../db/helpers.js';
import { startApp, startWorker, TEST_REDIS_URL } from './support/app.js';
import { EICAR, startFakeClamd } from './support/fake-clamd.js';

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
const ADMIN = { email: 'bibliothecaire.e2e@exemple.bf', password: 'Bibliotheque-e2e-2026', firstName: 'Aïcha', lastName: 'Traoré' };
const STUDENT = { email: 'lecteur.e2e@exemple.bf', password: 'Lecteur-e2e-2026' };

type Agent = ReturnType<typeof request.agent>;

describe('Bibliothèque documentaire', () => {
  let app: NestExpressApplication;
  let worker: INestApplicationContext;
  let clamd: Awaited<ReturnType<typeof startFakeClamd>>;
  let http: ReturnType<NestExpressApplication['getHttpServer']>;
  let admin: Agent;
  const db = pool('app');
  const handle = createDatabase(urls().app, { max: 2 });
  const redis = new Redis(TEST_REDIS_URL);
  const ids: Record<string, string> = {};

  const upload = (agent: Agent, file: Buffer, filename: string, fields: Record<string, string>) => {
    const req = agent.post('/api/admin/documents').attach('file', file, filename);
    for (const [k, v] of Object.entries(fields)) req.field(k, v);
    return req;
  };
  const baseFields = (subject: string, title: string) => ({
    title,
    subjectId: ids[subject],
    semesterId: ids.s1,
    academicYear: '2024-2025',
    examYear: '2025',
    evalType: 'EXAMEN_FINAL',
  });

  /** Attend la fin du traitement de la dernière version par le worker. */
  const processed = async (documentId: string) => {
    for (let i = 0; i < 240; i++) {
      const { body } = await admin.get(`/api/admin/documents/${documentId}`).expect(200);
      const latest = body.versions[0];
      const done = ['DONE', 'FAILED', 'SKIPPED'].includes(latest.file.processingStatus) || ['INFECTED', 'ERROR'].includes(latest.file.scanStatus);
      if (done && body.status !== 'PENDING_REVIEW') return body;
      if (done && latest.file.scanStatus === 'INFECTED') return body;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`Traitement non terminé pour ${documentId}`);
  };
  const search = async (params: Record<string, string>) =>
    (await request(http).get('/api/documents').query(params).expect(200)).body;

  beforeAll(async () => {
    await redis.flushdb();
    clamd = await startFakeClamd();
    await seedSystem(handle.db);
    await createAdmin(handle.db, ADMIN);
    const { rows } = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, status) VALUES ($1, $2, 'L', 'E', 'ACTIVE') RETURNING id`,
      [STUDENT.email, await hashPassword(STUDENT.password)],
    );
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'STUDENT'`, [rows[0].id]);

    app = await startApp();
    worker = await startWorker({ CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: String(clamd.port), WORKER_CONCURRENCY: '2' });
    http = app.getHttpServer();
    admin = request.agent(http);
    await admin.post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password }).expect(200);

    const create = async (path: string, body: object) => (await admin.post(`/api/admin/academic/${path}`).send(body).expect(201)).body.id as string;
    ids.faculty = await create('faculties', { kind: 'FACULTE', name: 'Faculté des sciences appliquées' });
    ids.physique = await create('programs', { facultyId: ids.faculty, name: 'Physique' });
    ids.chimie = await create('programs', { facultyId: ids.faculty, name: 'Chimie' });
    ids.gestion = await create('programs', { facultyId: ids.faculty, name: 'Gestion' });
    ids.level = await create('levels', { code: 'L2-DOC', label: 'Licence 2' });
    ids.s1 = await create('semesters', { levelId: ids.level, code: 'S3', label: 'Semestre 3' });
    for (const [key, name] of [['thermo', 'Thermodynamique'], ['electro', 'Électromagnétisme'], ['compta', 'Comptabilité générale'], ['proba', 'Probabilités'], ['orpheline', 'Matière sans filière']]) {
      ids[key] = await create('subjects', { name });
    }
    // Thermodynamique : tronc commun Physique + Chimie.
    for (const [subject, program] of [['thermo', 'physique'], ['thermo', 'chimie'], ['electro', 'physique'], ['compta', 'gestion'], ['proba', 'physique']]) {
      await create('offerings', { subjectId: ids[subject], programId: ids[program], semesterId: ids.s1 });
    }
  });

  afterAll(async () => {
    await worker.close();
    await app.close();
    await clamd.close();
    await db.end();
    await handle.pool.end();
    await redis.quit();
  });

  describe('Dépôt et traitement', () => {
    it('PDF avec texte : analysé, extrait, publié automatiquement, trouvable par son contenu', async () => {
      const res = await upload(admin, fixture('sujet-texte.pdf'), 'Thermo examen.pdf', {
        ...baseFields('thermo', 'Examen final de thermodynamique'),
        teacherName: 'Dr Ouattara',
        durationMinutes: '120',
        keywords: 'entropie, Carnot',
      }).expect(201);
      expect(res.body.processingQueued).toBe(true);
      expect(res.body.document.status).toBe('PENDING_REVIEW');
      expect(res.body.document.versions[0].file).toMatchObject({ scanStatus: 'PENDING', mimeType: 'application/pdf' });
      ids.thermoDoc = res.body.document.id;

      const doc = await processed(ids.thermoDoc);
      expect(doc.status).toBe('PUBLISHED');
      expect(doc.versions[0].file).toMatchObject({ scanStatus: 'CLEAN', processingStatus: 'DONE', pageCount: 1, ocrApplied: false });
      expect(clamd.scans()).toBeGreaterThan(0);

      const found = await search({ q: 'entropie' });
      expect(found.items.map((d: { id: string }) => d.id)).toContain(ids.thermoDoc);
      const hit = found.items.find((d: { id: string }) => d.id === ids.thermoDoc);
      expect(hit.excerpt).toMatch(/\[\[entropie\]\]/i);
      expect(hit.programs.map((p: { name: string }) => p.name)).toEqual(['Chimie', 'Physique']);
      expect(hit.subject.name).toBe('Thermodynamique');
    });

    it('sert le fichier : en ligne, par plages (visionneuse), et compte les téléchargements une seule fois', async () => {
      const inline = await request(http).get(`/api/documents/${ids.thermoDoc}/file`).buffer(true).expect(200);
      expect(inline.headers['content-type']).toBe('application/pdf');
      expect(inline.headers['content-disposition']).toMatch(/^inline;/);
      expect(inline.headers['content-security-policy']).toContain('sandbox');
      expect(inline.headers['accept-ranges']).toBe('bytes');

      const part = await request(http).get(`/api/documents/${ids.thermoDoc}/file`).set('Range', 'bytes=0-99').buffer(true).expect(206);
      expect(part.headers['content-length']).toBe('100');
      expect(part.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);

      await request(http).get(`/api/documents/${ids.thermoDoc}/file?download=1`).buffer(true).expect(200);
      await request(http).get(`/api/documents/${ids.thermoDoc}/file?download=1`).set('Range', 'bytes=500-999').buffer(true).expect(206);
      const detail = await request(http).get(`/api/documents/${ids.thermoDoc}`).expect(200);
      expect(detail.body.downloadCount).toBe(1);
      expect(detail.body.durationMinutes).toBe(120);
      expect(detail.body.keywords).toEqual(['entropie', 'carnot']);
    });

    it('PDF scanné : OCR appliqué, texte reconnu et PDF rendu interrogeable', async () => {
      const res = await upload(admin, fixture('sujet-scanne.pdf'), 'scan.pdf', {
        ...baseFields('electro', 'Rattrapage d’électromagnétisme'),
        evalType: 'RATTRAPAGE',
      }).expect(201);
      const doc = await processed(res.body.document.id);
      expect(doc.status).toBe('PUBLISHED');
      expect(doc.versions[0].file).toMatchObject({ ocrApplied: true, processingStatus: 'DONE' });
      ids.scanDoc = doc.id;

      const found = await search({ q: 'solénoïde' });
      expect(found.items.map((d: { id: string }) => d.id)).toContain(ids.scanDoc);
      const preview = await request(http).get(`/api/documents/${ids.scanDoc}/file`).buffer(true).expect(200);
      expect(preview.headers['content-type']).toBe('application/pdf');
      // La prévisualisation est le PDF produit par l'OCR, plus gros que l'original scanné (couche de texte).
      expect(Number(preview.headers['content-length'])).not.toBe(fixture('sujet-scanne.pdf').length);
    });

    it('DOCX : converti en PDF pour la prévisualisation, original téléchargeable', async () => {
      const res = await upload(admin, fixture('sujet.docx'), 'Devoir compta.docx', {
        ...baseFields('compta', 'Devoir de comptabilité générale'),
        evalType: 'DEVOIR_SURVEILLE',
      }).expect(201);
      const doc = await processed(res.body.document.id);
      expect(doc.versions[0].file).toMatchObject({ processingStatus: 'DONE', ocrApplied: false });
      ids.docxDoc = doc.id;
      expect((await search({ q: 'bilan d’ouverture' })).items.map((d: { id: string }) => d.id)).toContain(ids.docxDoc);

      const preview = await request(http).get(`/api/documents/${ids.docxDoc}/file`).buffer(true).expect(200);
      expect(preview.headers['content-type']).toBe('application/pdf');
      const original = await request(http).get(`/api/documents/${ids.docxDoc}/file?variant=original&download=1`).buffer(true).expect(200);
      expect(original.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      expect(original.headers['content-disposition']).toMatch(/^attachment; filename=".+\.docx"; filename\*=UTF-8''/);
    });

    it('image : lue par OCR et trouvable', async () => {
      const res = await upload(admin, fixture('td-photo.png'), 'photo.png', {
        ...baseFields('proba', 'TD de probabilités'),
        evalType: 'TRAVAUX_DIRIGES',
      }).expect(201);
      const doc = await processed(res.body.document.id);
      expect(doc.versions[0].file).toMatchObject({ mimeType: 'image/png', ocrApplied: true, processingStatus: 'DONE' });
      expect((await search({ q: 'binomiale' })).items.map((d: { id: string }) => d.id)).toContain(doc.id);
    });

    it('refuse un exécutable déguisé en PDF, sans rien stocker', async () => {
      const before = await db.query(`SELECT count(*)::int AS n FROM files`);
      const res = await upload(admin, fixture('faux.pdf'), 'sujet.pdf', baseFields('thermo', 'Faux sujet')).expect(415);
      expect(res.body.code).toBe('UNSUPPORTED_FILE_TYPE');
      const after = await db.query(`SELECT count(*)::int AS n FROM files`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });

    it('fichier infecté : bloqué, effacé du stockage, jamais servi', async () => {
      const infected = Buffer.concat([fixture('sujet-texte.pdf'), Buffer.from(`\n%${EICAR}\n`, 'latin1')]);
      const res = await upload(admin, infected, 'piege.pdf', baseFields('electro', 'Sujet piégé')).expect(201);
      const doc = await processed(res.body.document.id);
      expect(doc.status).toBe('REJECTED');
      expect(doc.versions[0].file).toMatchObject({ scanStatus: 'INFECTED', scanSignature: 'Eicar-Test-Signature' });
      await request(http).get(`/api/documents/${doc.id}`).expect(404);
      await request(http).get(`/api/documents/${doc.id}/file`).expect(404);
      const adminFile = await admin.get(`/api/admin/documents/${doc.id}/versions/${doc.versions[0].id}/file`).expect(409);
      expect(adminFile.body.code).toBe('FILE_NOT_READY');
      await admin.post(`/api/admin/documents/${doc.id}/publish`).expect(409);

      const { rows } = await db.query(`SELECT storage_key FROM files WHERE id = $1`, [doc.versions[0].file.id]);
      const s3 = new S3Client({ endpoint: inject('s3Endpoint'), region: 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: 'aube-dev', secretAccessKey: 'aube-dev-secret' } });
      await expect(s3.send(new HeadObjectCommand({ Bucket: 'aube-test', Key: rows[0].storage_key }))).rejects.toThrow();
      const audit = await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'documents.file.infected' AND target_id = $1`, [doc.versions[0].file.id]);
      expect(audit.rows[0].n).toBe(1);
    });

    it('détecte les doublons exacts, et signale les titres proches', async () => {
      const dup = await upload(admin, fixture('sujet-texte.pdf'), 'copie.pdf', baseFields('thermo', 'Autre titre')).expect(409);
      expect(dup.body.code).toBe('DUPLICATE_FILE');
      expect(dup.body.details.documents[0].id).toBe(ids.thermoDoc);

      const near = await upload(admin, fixture('td-photo.png'), 'v.png', {
        ...baseFields('thermo', 'Examen final de thermodynamique.'),
        allowDuplicate: 'true',
        publish: 'false',
      }).expect(201);
      expect(near.body.similar.map((s: { id: string }) => s.id)).toContain(ids.thermoDoc);
      ids.nearDoc = near.body.document.id;
    });

    it('refuse une matière non enseignée au semestre choisi', async () => {
      const res = await upload(admin, fixture('sujet.docx'), 'x.docx', baseFields('orpheline', 'Sujet sans filière')).expect(422);
      expect(res.body.code).toBe('SUBJECT_NOT_OFFERED');
    });

    it('refuse un fichier trop volumineux', async () => {
      const big = Buffer.concat([fixture('sujet-texte.pdf'), Buffer.alloc(26 * 1024 * 1024)]);
      const res = await upload(admin, big, 'gros.pdf', baseFields('thermo', 'Trop gros')).expect(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('Cycle de vie', () => {
    it('un document non publié reste invisible jusqu’à sa publication', async () => {
      const doc = await processed(ids.nearDoc);
      expect(doc.status).toBe('DRAFT');
      await request(http).get(`/api/documents/${ids.nearDoc}`).expect(404);
      await admin.post(`/api/admin/documents/${ids.nearDoc}/publish`).expect(200);
      await request(http).get(`/api/documents/${ids.nearDoc}`).expect(200);
    });

    it('une nouvelle version remplace la courante une fois traitée, l’ancienne reste dans l’historique', async () => {
      const res = await admin
        .post(`/api/admin/documents/${ids.thermoDoc}/versions`)
        .attach('file', fixture('sujet.docx'), 'v2.docx')
        .field('changeNote', 'Énoncé corrigé')
        .expect(201);
      expect(res.body.document.versions.find((v: { isCurrent: boolean }) => v.isCurrent).versionNo).toBe(1);
      const doc = await processed(ids.thermoDoc);
      const current = doc.versions.find((v: { isCurrent: boolean }) => v.isCurrent);
      expect(current).toMatchObject({ versionNo: 2, changeNote: 'Énoncé corrigé' });
      expect(doc.versions).toHaveLength(2);
      expect(doc.status).toBe('PUBLISHED');
      const original = await request(http).get(`/api/documents/${ids.thermoDoc}/file?variant=original`).buffer(true).expect(200);
      expect(original.headers['content-type']).toContain('wordprocessingml');
      // L'index suit la nouvelle version : l'ancien contenu n'est plus trouvé dans ce document.
      expect((await search({ q: 'Carnot rendement' })).items.map((d: { id: string }) => d.id)).not.toContain(ids.thermoDoc);
    });

    it('archive (avec motif) puis restaure', async () => {
      await admin.post(`/api/admin/documents/${ids.docxDoc}/archive`).send({ reason: 'Sujet erroné, remplacé' }).expect(200);
      await request(http).get(`/api/documents/${ids.docxDoc}`).expect(404);
      expect((await search({ q: 'comptabilité' })).items.map((d: { id: string }) => d.id)).not.toContain(ids.docxDoc);
      const restored = await admin.post(`/api/admin/documents/${ids.docxDoc}/restore`).expect(200);
      expect(restored.body.status).toBe('PUBLISHED');
      await request(http).get(`/api/documents/${ids.docxDoc}`).expect(200);
    });

    it('modifie les métadonnées et journalise l’état avant et après', async () => {
      await admin.patch(`/api/admin/documents/${ids.scanDoc}`).send({ teacherName: 'Pr Sanou', examYear: 2024 }).expect(200);
      const { rows } = await db.query(`SELECT before, after FROM audit_logs WHERE action = 'documents.document.update' AND target_id = $1`, [ids.scanDoc]);
      expect(rows[0].before).toEqual({ teacherName: null, examYear: 2025 });
      expect(rows[0].after).toEqual({ teacherName: 'Pr Sanou', examYear: 2024 });
    });
  });

  describe('Recherche', () => {
    it('combine les filtres (filière en tronc commun, type, année, enseignant)', async () => {
      const ofPhysique = (await search({ programId: ids.physique })).items.map((d: { id: string }) => d.id);
      const ofChimie = (await search({ programId: ids.chimie })).items.map((d: { id: string }) => d.id);
      expect(ofPhysique).toEqual(expect.arrayContaining([ids.thermoDoc, ids.scanDoc]));
      expect(ofChimie).toContain(ids.thermoDoc);
      expect(ofChimie).not.toContain(ids.scanDoc);

      const rattrapages = await search({ evalType: 'RATTRAPAGE', programId: ids.physique });
      expect(rattrapages.items.map((d: { id: string }) => d.id)).toEqual([ids.scanDoc]);
      expect((await search({ teacher: 'sanou' })).items.map((d: { id: string }) => d.id)).toEqual([ids.scanDoc]);
      expect((await search({ academicYear: '2023-2024' })).total).toBe(0);
      expect((await search({ q: 'électromagnetisme', examYear: '2024' })).items.map((d: { id: string }) => d.id)).toEqual([ids.scanDoc]);
    });

    it('tolère les fautes de frappe dans le titre, et pagine', async () => {
      expect((await search({ q: 'thermodinamique' })).items.length).toBeGreaterThan(0);
      const page = await search({ pageSize: '2', page: '1' });
      expect(page.items).toHaveLength(2);
      expect(page.total).toBeGreaterThan(2);
    });

    it('valide les paramètres', async () => {
      const res = await request(http).get('/api/documents').query({ evalType: 'INCONNU', pageSize: '500' }).expect(400);
      expect(res.body.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['evalType', 'pageSize']));
    });
  });

  describe('Droits et signalements', () => {
    it('réserve le dépôt aux gestionnaires de la bibliothèque', async () => {
      await upload(request.agent(http), fixture('sujet.docx'), 'x.docx', baseFields('thermo', 'Anonyme')).expect(401);
      const student = request.agent(http);
      await student.post('/api/auth/login').send(STUDENT).expect(200);
      await upload(student, fixture('sujet.docx'), 'x.docx', baseFields('thermo', 'Étudiant')).expect(403);
    });

    it('permet de signaler une erreur sans compte ; l’administration traite le signalement', async () => {
      const created = await request(http)
        .post(`/api/documents/${ids.thermoDoc}/reports`)
        .send({ reason: 'ERREUR_METADONNEES', message: 'L’année est 2023-2024.' })
        .expect(201);
      const list = await admin.get('/api/admin/reports?status=OPEN').expect(200);
      expect(list.body.map((r: { id: string }) => r.id)).toContain(created.body.id);
      const updated = await admin.patch(`/api/admin/reports/${created.body.id}`).send({ status: 'RESOLVED', resolutionNote: 'Corrigé' }).expect(200);
      expect(updated.body.status).toBe('RESOLVED');
      await request(http).post(`/api/documents/${ids.nearDoc}x/reports`).send({ reason: 'AUTRE' }).expect(400);
    });
  });
});
