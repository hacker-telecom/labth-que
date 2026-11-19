import { Controller, Get, Inject, Logger } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ERROR_BODY_SCHEMA } from '../../common/http/openapi.js';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import { PG_POOL } from '../../infra/database/database.module.js';
import { REDIS } from '../../infra/redis/redis.module.js';

const CHECK_TIMEOUT_MS = 2_000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('délai dépassé')), CHECK_TIMEOUT_MS).unref(),
    ),
  ]);
}

@ApiTags('Santé')
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Santé');

  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Le processus répond (sonde de vivacité, sans dépendance).' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  // Placé au-dessus de @HealthCheck() pour remplacer sa description du 503 :
  // le filtre d'erreurs renvoie le format commun, sondes dans `details`.
  @ApiResponse(
    {
      status: 503,
      description: 'Au moins une dépendance est injoignable (état des sondes dans `details`).',
      schema: ERROR_BODY_SCHEMA,
    },
    { overrideExisting: true },
  )
  @HealthCheck()
  @ApiOperation({
    summary: 'Le service peut traiter des requêtes : PostgreSQL et Redis joignables (503 sinon).',
  })
  ready() {
    return this.health.check([
      async () => {
        const indicator = this.indicators.check('database');
        try {
          await withTimeout(this.pool.query('SELECT 1'));
          return indicator.up();
        } catch (error) {
          this.logger.warn({ err: error }, 'Sonde PostgreSQL en échec');
          return indicator.down({ message: 'PostgreSQL injoignable' });
        }
      },
      async () => {
        const indicator = this.indicators.check('redis');
        try {
          await withTimeout(this.redis.ping());
          return indicator.up();
        } catch (error) {
          this.logger.warn({ err: error }, 'Sonde Redis en échec');
          return indicator.down({ message: 'Redis injoignable' });
        }
      },
    ]);
  }
}
