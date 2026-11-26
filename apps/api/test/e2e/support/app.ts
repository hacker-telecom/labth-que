import type { NestExpressApplication } from '@nestjs/platform-express';
import { inject } from 'vitest';
import { createApp } from '../../../src/app.factory.js';
import { TestRoutesModule } from './test-routes.module.js';

export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';

/**
 * Démarre l'application réelle (même fabrique que main.ts) avec les routes de
 * test, sur la base de test créée par le globalSetup.
 */
export async function startApp(
  overrides: Record<string, string | undefined> = {},
): Promise<NestExpressApplication> {
  const saved = { ...process.env };
  const values: Record<string, string | undefined> = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: inject('db').app,
    REDIS_URL: TEST_REDIS_URL,
    JSON_BODY_LIMIT: '2kb',
    SWAGGER_ENABLED: 'true',
    LOGIN_RATE_LIMIT_PER_IP: '1000',
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    const app = await createApp({ imports: [TestRoutesModule] });
    await app.init();
    return app;
  } finally {
    process.env = saved;
  }
}
