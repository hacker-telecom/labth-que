import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { KEEP_ALIVE_TIMEOUT_MS } from '../../src/app.factory.js';
import { startApp, TEST_REDIS_URL } from './support/app.js';

const UUID = /^[0-9a-f-]{36}$/;

describe('Socle HTTP', () => {
  let app: NestExpressApplication;
  let http: ReturnType<NestExpressApplication['getHttpServer']>;
  const redis = new Redis(TEST_REDIS_URL);

  beforeAll(async () => {
    await redis.flushdb();
    app = await startApp();
    http = app.getHttpServer();
  });
  afterAll(async () => {
    await app.close();
    await redis.quit();
  });

  describe('Santé', () => {
    it('répond à la sonde de vivacité', async () => {
      const res = await request(http).get('/api/health/live').expect(200);
      expect(res.body).toEqual({ status: 'ok' });
    });

    it('vérifie PostgreSQL et Redis dans la sonde de disponibilité', async () => {
      const res = await request(http).get('/api/health/ready').expect(200);
      expect(res.body.details.database.status).toBe('up');
      expect(res.body.details.redis.status).toBe('up');
    });
  });

  it('garde les connexions ouvertes plus longtemps que le proxy placé devant', () => {
    // Sinon le proxy réutilise une connexion que Node vient de fermer : « socket hang up ».
    const server = http as Server;
    expect(server.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
    expect(KEEP_ALIVE_TIMEOUT_MS).toBeGreaterThan(60_000);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });

  describe('En-têtes et identifiant de requête', () => {
    it('pose les en-têtes de sécurité et masque la technologie', async () => {
      const res = await request(http).get('/api/health/live');
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['content-security-policy']).toContain("script-src 'self'");
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('attribue un identifiant de requête, ou reprend celui de Nginx s’il est sûr', async () => {
      const generated = await request(http).get('/api/health/live');
      expect(generated.headers['x-request-id']).toMatch(UUID);

      const kept = await request(http).get('/api/health/live').set('X-Request-Id', 'nginx-abc123def456');
      expect(kept.headers['x-request-id']).toBe('nginx-abc123def456');

      const rejected = await request(http).get('/api/health/live').set('X-Request-Id', '<script>alert(1)</script>');
      expect(rejected.headers['x-request-id']).toMatch(UUID);
    });
  });

  describe('Format des erreurs', () => {
    it('route inconnue : 404 en français avec la référence de la requête', async () => {
      const res = await request(http).get('/api/inexistant').expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Ressource introuvable.',
        requestId: res.headers['x-request-id'],
      });
    });

    it('erreur métier : code et message transmis tels quels', async () => {
      const res = await request(http).get('/api/__test/app-error').expect(404);
      expect(res.body.code).toBe('PROGRAM_NOT_FOUND');
      expect(res.body.message).toBe('Filière introuvable.');
    });

    it('erreur inattendue : 500 sans aucun détail interne', async () => {
      const res = await request(http).get('/api/__test/boom').expect(500);
      expect(res.body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(res.body)).not.toMatch(/confidentiel|secret|stack|at /);
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('JSON mal formé : 400 explicite, avec une référence', async () => {
      const res = await request(http)
        .post('/api/__test/echo')
        .set('Content-Type', 'application/json')
        .send('{mal formé')
        .expect(400);
      expect(res.body.message).toBe('Corps de requête JSON invalide.');
      expect(res.body.requestId).toMatch(UUID);
    });

    it('corps trop volumineux : 413', async () => {
      const res = await request(http)
        .post('/api/__test/echo')
        .send({ title: 'x'.repeat(5_000), examYear: 2024 })
        .expect(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('doublon en base : 409 avec le nom de la contrainte, sans SQL', async () => {
      const res = await request(http).post('/api/__test/duplicate').expect(409);
      expect(res.body.code).toBe('CONFLICT');
      expect(res.body.details).toEqual({ constraint: 'roles_code_unique' });
      expect(JSON.stringify(res.body)).not.toMatch(/insert|duplicate key/i);
    });

    it('règle de cohérence violée en base : 422', async () => {
      const res = await request(http).post('/api/__test/rule-violation').expect(422);
      expect(res.body.code).toBe('BUSINESS_RULE_VIOLATION');
      expect(res.body.details).toEqual({ constraint: 'faculties_slug_format' });
    });
  });

  describe('Validation des entrées', () => {
    it('refuse des données invalides avec des messages en français, champ par champ', async () => {
      const res = await request(http)
        .post('/api/__test/echo')
        .send({ title: 'ab', examYear: 1800 })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      const paths = res.body.details.map((d: { path: string }) => d.path);
      expect(paths).toEqual(expect.arrayContaining(['title', 'examYear']));
      const titleIssue = res.body.details.find((d: { path: string }) => d.path === 'title');
      expect(titleIssue.message).toMatch(/trop petit|caractères/i);
    });

    it('accepte et normalise des données valides', async () => {
      const res = await request(http)
        .post('/api/__test/echo')
        .send({ title: 'Examen final', examYear: '2024' })
        .expect(201);
      expect(res.body).toEqual({ title: 'Examen final', examYear: 2024, tags: [] });
    });

    it('rejette les clés de prototype injectées', async () => {
      const res = await request(http)
        .post('/api/__test/echo')
        .set('Content-Type', 'application/json')
        .send('{"title":"Examen","examYear":2024,"__proto__":{"admin":true}}')
        .expect(201);
      expect(res.body.admin).toBeUndefined();
      expect(({} as Record<string, unknown>).admin).toBeUndefined();
    });

    it('valide les paramètres de route', async () => {
      await request(http).get('/api/__test/items/pas-un-uuid').expect(400);
      await request(http).get('/api/__test/items/0195f4a2-8b7c-7d3e-9f10-123456789abc').expect(200);
    });
  });

  describe('Limitation des requêtes', () => {
    it('bloque au-delà de la limite, en français, avec un délai de nouvel essai', async () => {
      for (let i = 0; i < 3; i++) await request(http).get('/api/__test/limited').expect(200);
      const res = await request(http).get('/api/__test/limited').expect(429);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
      expect(res.body.message).toBe('Trop de requêtes. Réessayez dans quelques instants.');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('partage les compteurs dans Redis (plusieurs instances de l’API)', async () => {
      const keys = await redis.keys('aube:throttle:*');
      expect(keys.length).toBeGreaterThan(0);
    });

    it('n’applique pas la limite aux sondes de santé', async () => {
      const res = await request(http).get('/api/health/live');
      expect(res.headers['x-ratelimit-limit']).toBeUndefined();
    });
  });

  describe('Documentation', () => {
    it('publie le document OpenAPI, schémas Zod compris', async () => {
      const res = await request(http).get('/api/openapi.json').expect(200);
      const echo = res.body.paths['/api/__test/echo'].post;
      const schema = echo.requestBody.content['application/json'].schema;
      const resolved = schema.$ref
        ? res.body.components.schemas[schema.$ref.split('/').pop()]
        : schema;
      expect(Object.keys(resolved.properties)).toEqual(['title', 'examYear', 'tags']);
      expect(resolved.required).toEqual(expect.arrayContaining(['title', 'examYear']));
    });

    it('sert l’interface Swagger', async () => {
      const res = await request(http).get('/api/docs/').expect(200);
      expect(res.text).toContain('swagger-ui');
    });
  });
});

describe('Démarrage dégradé et production', () => {
  it('signale une base injoignable sur /health/ready (503) tout en restant vivant', async () => {
    const app = await startApp({
      DATABASE_URL: 'postgres://aube_app:x@localhost:5999/aube_test',
    });
    try {
      const http = app.getHttpServer();
      await request(http).get('/api/health/live').expect(200);
      const res = await request(http).get('/api/health/ready').expect(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.body.details.database.status).toBe('down');
      expect(res.body.details.redis.status).toBe('up');
      expect(JSON.stringify(res.body)).not.toContain('5999');
    } finally {
      await app.close();
    }
  });

  it('continue de limiter les requêtes si Redis tombe (repli en mémoire)', async () => {
    const app = await startApp({ REDIS_URL: 'redis://localhost:6390' });
    try {
      const http = app.getHttpServer();
      for (let i = 0; i < 3; i++) await request(http).get('/api/__test/limited').expect(200);
      await request(http).get('/api/__test/limited').expect(429);
      const ready = await request(http).get('/api/health/ready').expect(503);
      expect(ready.body.details.redis.status).toBe('down');
    } finally {
      await app.close();
    }
  });

  it('n’expose pas Swagger en production par défaut', async () => {
    const app = await startApp({
      NODE_ENV: 'production',
      SWAGGER_ENABLED: undefined,
      APP_ORIGIN: 'https://archives.exemple.bf',
      IP_HASH_SALT: 'sel-de-test-'.repeat(4),
      CLAMAV_HOST: '127.0.0.1',
      S3_ACCESS_KEY_ID: 'aube-test',
      S3_SECRET_ACCESS_KEY: 'secret-de-test-'.repeat(3),
    });
    try {
      await request(app.getHttpServer()).get('/api/openapi.json').expect(404);
    } finally {
      await app.close();
    }
  });
});
