import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module.js';

/** Point d'entrée du worker : `node dist/worker.js` (production), `npm run worker:dev` (développement). */
export async function createWorker() {
  const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(), {
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production', prefix: 'aube-worker' }),
  });
  app.enableShutdownHooks();
  return app;
}

if (/[\\/]worker\.[jt]s$/.test(process.argv[1] ?? '')) {
  try {
    await createWorker();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
