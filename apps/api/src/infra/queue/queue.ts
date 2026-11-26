import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import type { AppConfig } from '../../config/env.js';

export const INGESTION_QUEUE = 'ingestion';
export const QUEUE_PREFIX = 'aube';
export const INGESTION = Symbol('INGESTION_QUEUE');

export interface IngestionJob {
  fileId: string;
  documentId: string;
  documentVersionId: string;
  /** Publier le document dès que le fichier est sain et traité. */
  publishWhenReady: boolean;
  /** Faire de cette version la version courante une fois traitée. */
  makeCurrent: boolean;
  requestedBy: string;
}

/**
 * Connexion BullMQ : dédiée (BullMQ exige `maxRetriesPerRequest: null`),
 * distincte du client Redis de l'API qui, lui, échoue vite.
 */
export function queueConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

@Global()
@Module({
  providers: [
    {
      provide: INGESTION,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) =>
        new Queue<IngestionJob>(INGESTION_QUEUE, {
          prefix: QUEUE_PREFIX,
          connection: queueConnection(config.get('REDIS_URL', { infer: true })),
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 10_000 },
            removeOnComplete: { age: 7 * 86_400 },
            removeOnFail: { age: 30 * 86_400 },
          },
        }),
    },
  ],
  exports: [INGESTION],
})
export class QueueModule implements OnApplicationShutdown {
  constructor(@Inject(INGESTION) private readonly queue: Queue<IngestionJob>) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
