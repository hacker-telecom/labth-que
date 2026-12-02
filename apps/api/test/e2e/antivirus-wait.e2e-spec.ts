import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { createDatabase } from '../../src/database/client.js';
import { seedSystem } from '../../src/database/seeds/system.js';
import { pingClamd } from '../../src/infra/antivirus/clamav.js';
import { IngestionWorker } from '../../src/modules/ingestion/ingestion.worker.js';
import { createAdmin } from '../../src/scripts/create-admin.js';
import { urls } from '../db/helpers.js';
import { startApp, startWorker, TEST_REDIS_URL } from './support/app.js';
import { startFakeClamd } from './support/fake-clamd.js';

const ADMIN = { email: 'antivirus.e2e@exemple.bf', password: 'Antivirus-e2e-2026', firstName: 'Issa', lastName: 'Compaoré' };

/** Un port libre, sur lequel rien n'écoute encore. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('Worker et antivirus pas encore prêt', () => {
  let app: NestExpressApplication;
  let worker: INestApplicationContext;
  let clamd: Awaited<ReturnType<typeof startFakeClamd>> | undefined;
  const handle = createDatabase(urls().app, { max: 2 });
  const redis = new Redis(TEST_REDIS_URL);

  beforeAll(async () => {
    await redis.flushdb();
    await seedSystem(handle.db);
    await createAdmin(handle.db, ADMIN);
    app = await startApp();
  });

  afterAll(async () => {
    await worker?.close();
    await app.close();
    await clamd?.close();
    await handle.pool.end();
    await redis.quit();
  });

  it('PING : distingue un démon prêt d’un port fermé', async () => {
    const port = await freePort();
    expect(await pingClamd({ host: '127.0.0.1', port, timeoutMs: 2000 })).toBe(false);
    const server = await startFakeClamd({ port });
    expect(await pingClamd({ host: '127.0.0.1', port })).toBe(true);
    await server.close();
  });

  it('les fichiers déposés attendent l’antivirus, puis sont traités dès qu’il répond', async () => {
    const port = await freePort();
    worker = await startWorker({ CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: String(port) });

    const admin = request.agent(app.getHttpServer());
    await admin.post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password }).expect(200);
    const create = async (path: string, body: object) =>
      (await admin.post(`/api/admin/academic/${path}`).send(body).expect(201)).body.id as string;
    const faculty = await create('faculties', { kind: 'ECOLE', name: 'École d’essai antivirus' });
    const program = await create('programs', { facultyId: faculty, name: 'Géosciences' });
    const level = await create('levels', { code: 'L1-AV', label: 'Licence 1' });
    const semester = await create('semesters', { levelId: level, code: 'S1', label: 'Semestre 1' });
    const subject = await create('subjects', { name: 'Géologie générale' });
    await create('offerings', { subjectId: subject, programId: program, semesterId: semester });

    const pdf = Buffer.concat([
      readFileSync(new URL('../fixtures/sujet-texte.pdf', import.meta.url)),
      Buffer.from('\n% attente antivirus\n'),
    ]);
    const { body } = await admin
      .post('/api/admin/documents')
      .attach('file', pdf, 'geologie.pdf')
      .field('title', 'Examen de géologie générale')
      .field('subjectId', subject)
      .field('semesterId', semester)
      .field('academicYear', '2024-2025')
      .field('evalType', 'EXAMEN_FINAL')
      .expect(201);
    const id = body.document.id as string;

    // Antivirus absent : rien n'est traité, rien n'est publié, rien n'est en erreur.
    await new Promise((r) => setTimeout(r, 4000));
    let doc = (await admin.get(`/api/admin/documents/${id}`).expect(200)).body;
    expect(doc.status).toBe('PENDING_REVIEW');
    expect(doc.versions[0].file.scanStatus).toBe('PENDING');

    clamd = await startFakeClamd({ port });
    await worker.get(IngestionWorker).ready;
    for (let i = 0; i < 120 && doc.status !== 'PUBLISHED'; i++) {
      await new Promise((r) => setTimeout(r, 500));
      doc = (await admin.get(`/api/admin/documents/${id}`).expect(200)).body;
    }
    expect(doc.status).toBe('PUBLISHED');
    expect(doc.versions[0].file.scanStatus).toBe('CLEAN');
    expect(clamd.scans()).toBe(1);
  });
});
