import type { NestExpressApplication } from '@nestjs/platform-express';
import { inject } from 'vitest';
import type { INestApplicationContext } from '@nestjs/common';
import { createApp } from '../../../src/app.factory.js';
import { createWorker } from '../../../src/worker.js';
import { TestRoutesModule } from './test-routes.module.js';

export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';

/**
 * Démarre l'application réelle (même fabrique que main.ts) avec les routes de
 * test, sur la base de test créée par le globalSetup.
 */
function testEnv(overrides: Record<string, string | undefined>): Record<string, string | undefined> {
  return {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: inject('db').app,
    REDIS_URL: TEST_REDIS_URL,
    JSON_BODY_LIMIT: '2kb',
    SWAGGER_ENABLED: 'true',
    LOGIN_RATE_LIMIT_PER_IP: '1000',
    S3_ENDPOINT: inject('s3Endpoint'),
    S3_BUCKET: 'aube-test',
    ...overrides,
  };
}

/** Applique un environnement de test le temps de construire l'application. */
async function withEnv<T>(overrides: Record<string, string | undefined>, build: () => Promise<T>): Promise<T> {
  const saved = { ...process.env };
  for (const [key, value] of Object.entries(testEnv(overrides))) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await build();
  } finally {
    process.env = saved;
  }
}

export function startApp(overrides: Record<string, string | undefined> = {}): Promise<NestExpressApplication> {
  return withEnv(overrides, async () => {
    const app = await createApp({ imports: [TestRoutesModule] });
    await app.init();
    return app;
  });
}

/** Worker réel (antivirus, extraction, OCR) dans le processus de test. */
export function startWorker(overrides: Record<string, string | undefined> = {}): Promise<INestApplicationContext> {
  return withEnv(overrides, () => createWorker());
}
