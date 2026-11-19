import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type pg from 'pg';
import type { AppConfig } from '../../config/env.js';
import { createDatabase, type Database, type DatabaseHandle } from '../../database/client.js';

/** Jeton d'injection de la base Drizzle : `@Inject(DATABASE) db: Database`. */
export const DATABASE = Symbol('DATABASE');
/** Pool `pg` sous-jacent (sondes de santé, requêtes SQL brutes). */
export const PG_POOL = Symbol('PG_POOL');
const DATABASE_HANDLE = Symbol('DATABASE_HANDLE');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_HANDLE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>): DatabaseHandle => {
        const handle = createDatabase(config.get('DATABASE_URL', { infer: true }), {
          max: config.get('DATABASE_POOL_MAX', { infer: true }),
        });
        const logger = new Logger('Base de données');
        // Sans écouteur, une connexion inactive coupée par le serveur ferait tomber le processus.
        handle.pool.on('error', (error) =>
          logger.error({ err: error }, 'Connexion PostgreSQL inactive perdue'),
        );
        return handle;
      },
    },
    {
      provide: DATABASE,
      inject: [DATABASE_HANDLE],
      useFactory: (handle: DatabaseHandle): Database => handle.db,
    },
    {
      provide: PG_POOL,
      inject: [DATABASE_HANDLE],
      useFactory: (handle: DatabaseHandle): pg.Pool => handle.pool,
    },
  ],
  exports: [DATABASE, PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
