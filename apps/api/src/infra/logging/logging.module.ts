import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { AppConfig } from '../../config/env.js';

/** Identifiant de requête accepté depuis l'extérieur (Nginx) : court et sans caractère spécial. */
const INCOMING_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function resolveRequestId(req: IncomingMessage, res: ServerResponse): string {
  // Déjà attribué par le middleware posé avant la lecture du corps (app.factory.ts).
  const existing = (req as IncomingMessage & { id?: unknown }).id;
  if (typeof existing === 'string') return existing;
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && INCOMING_REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

/**
 * Journaux structurés JSON (pino), un identifiant par requête, renvoyé dans
 * l'en-tête X-Request-Id et dans chaque réponse d'erreur.
 * Jamais journalisés : cookies, en-tête Authorization, Set-Cookie, corps de
 * requête, adresse IP du client.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const isDev = config.get('NODE_ENV', { infer: true }) === 'development';
        return {
          pinoHttp: {
            level: config.get('LOG_LEVEL', { infer: true }),
            genReqId: resolveRequestId,
            transport: isDev
              ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' } }
              : undefined,
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'res.headers["set-cookie"]',
              ],
              censor: '[masqué]',
            },
            serializers: {
              req: (req: { id: string; method: string; url: string }) => ({
                id: req.id,
                method: req.method,
                url: req.url,
              }),
              res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
            },
            customLogLevel: (_req: IncomingMessage, res: ServerResponse, error?: Error) => {
              if (error || res.statusCode >= 500) return 'error';
              if (res.statusCode >= 400) return 'warn';
              return 'info';
            },
            autoLogging: {
              ignore: (req: IncomingMessage) => req.url?.startsWith('/api/health') ?? false,
            },
          },
        };
      },
    }),
  ],
})
export class LoggingModule {}
