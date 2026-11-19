import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { AppConfig } from '../../config/env.js';

export const REDIS = Symbol('REDIS');

/**
 * Client Redis partagé (limitation des requêtes ; files de tâches ensuite).
 * Les commandes échouent immédiatement si Redis est injoignable (pas de file
 * d'attente hors ligne) : les appelants décident alors d'un repli, au lieu de
 * bloquer les requêtes HTTP.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<AppConfig, true>): Promise<Redis> => {
        const logger = new Logger('Redis');
        const client = new Redis(config.get('REDIS_URL', { infer: true }), {
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          connectTimeout: 5_000,
          retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
        });
        let lastErrorLog = 0;
        client.on('error', (error) => {
          // Une erreur par 30 s au plus, pour ne pas inonder les journaux pendant une panne.
          if (Date.now() - lastErrorLog > 30_000) {
            lastErrorLog = Date.now();
            logger.error({ err: error }, 'Redis injoignable');
          }
        });
        client.on('ready', () => logger.log('Connecté à Redis'));
        try {
          await client.connect();
        } catch {
          // L'application démarre quand même ; la sonde /health/ready signale la panne.
          logger.warn('Redis indisponible au démarrage : nouvelles tentatives en arrière-plan.');
        }
        return client;
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'end') return;
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}
