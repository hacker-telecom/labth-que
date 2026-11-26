import { readFileSync } from 'node:fs';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Express } from 'express';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { Logger } from 'nestjs-pino';
import { AppModule, type AppModuleOptions } from './app.module.js';
import { GLOBAL_ERROR_RESPONSES } from './common/http/openapi.js';
import { securityHeaders } from './common/http/security.js';
import type { AppConfig } from './config/env.js';
import { resolveRequestId } from './infra/logging/logging.module.js';

export const API_PREFIX = 'api';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

/**
 * Construit l'application HTTP complète. Utilisé par `main.ts` ET par les
 * tests de bout en bout, pour que les tests vérifient la configuration réelle.
 */
export async function createApp(
  options: AppModuleOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(options),
    { bufferLogs: true, bodyParser: false },
  );
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));
  app.disable('x-powered-by');
  (app.getHttpAdapter().getInstance() as Express).locals.loginRateLimitPerIp = config.get('LOGIN_RATE_LIMIT_PER_IP', { infer: true });
  // Identifiant attribué avant toute lecture du corps : même une requête
  // mal formée reçoit une référence traçable dans les journaux.
  app.use((req: IncomingMessage & { id?: string }, res: ServerResponse, next: () => void) => {
    req.id = resolveRequestId(req, res);
    next();
  });
  app.use(securityHeaders());
  app.useBodyParser('json', { limit: config.get('JSON_BODY_LIMIT', { infer: true }) });
  app.use(cookieParser());

  const origins = config.get('CORS_ORIGINS', { infer: true });
  if (origins.length > 0) {
    app.enableCors({ origin: origins, credentials: true });
  }

  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    setupSwagger(app);
  }
  // Derrière un proxy (Nginx, portail Next.js en développement), les connexions sont
  // réutilisées : l'API doit les garder ouvertes plus longtemps que le proxy, sinon une
  // requête peut partir sur une connexion que Node vient de fermer (« socket hang up »).
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = KEEP_ALIVE_TIMEOUT_MS + 1_000;
  return app;
}

/** Plus long que la réutilisation des connexions amont de Nginx (keepalive_timeout : 60 s par défaut). */
export const KEEP_ALIVE_TIMEOUT_MS = 75_000;

/** Document OpenAPI de l'API (aussi exporté vers apps/api/openapi.json pour le client web). */
export function buildOpenApiDocument(app: INestApplication) {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('AUBE NOUVELLE ARCHIVES — API')
      .setDescription(
        'API de la bibliothèque numérique de l’Université Aube Nouvelle. ' +
          'Toutes les erreurs suivent le format { statusCode, code, message, details?, requestId }.',
      )
      .setVersion(version)
      .addGlobalResponse(...GLOBAL_ERROR_RESPONSES)
      .addCookieAuth('aube_session', { type: 'apiKey', in: 'cookie', description: 'Session (préfixe __Host- en production).' })
      .build(),
  );
}

function setupSwagger(app: INestApplication): void {
  const document = buildOpenApiDocument(app);
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, document, {
    jsonDocumentUrl: `${API_PREFIX}/openapi.json`,
    customSiteTitle: 'AUBE NOUVELLE ARCHIVES — API',
  });
}
