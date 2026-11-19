import { ConfigService } from '@nestjs/config';
import { createApp } from './app.factory.js';
import type { AppConfig } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await createApp();
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
  await app.listen(
    config.get('PORT', { infer: true }),
    config.get('HOST', { infer: true }),
  );
}

try {
  await bootstrap();
} catch (error) {
  // Erreur de démarrage (configuration invalide, port occupé…) : message clair et arrêt.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
