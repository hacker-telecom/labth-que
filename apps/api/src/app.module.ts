import { type DynamicModule, Module, type ModuleMetadata } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { DEFAULTS_BY_STATUS } from './common/errors/error-codes.js';
import { createValidationPipe } from './common/validation/validation.js';
import { type AppConfig, validateEnv } from './config/env.js';
import { DatabaseModule } from './infra/database/database.module.js';
import { LoggingModule } from './infra/logging/logging.module.js';
import { REDIS, RedisModule } from './infra/redis/redis.module.js';
import { RedisThrottlerStorage } from './infra/throttling/redis-throttler.storage.js';
import { QueueModule } from './infra/queue/queue.js';
import { StorageModule } from './infra/storage/storage.service.js';
import { AcademicModule } from './modules/academic/academic.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { AuditModule } from './modules/audit/audit.service.js';
import { AuthGuard } from './modules/auth/auth.guard.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CsrfGuard } from './modules/auth/csrf.guard.js';
import { HealthController } from './modules/health/health.controller.js';

export interface AppModuleOptions {
  /** Modules supplémentaires (utilisé par les tests de bout en bout). */
  imports?: ModuleMetadata['imports'];
}

@Module({})
export class AppModule {
  /**
   * Module dynamique : la configuration est lue et validée à l'appel de
   * forRoot(), ce qui permet aux tests de démarrer l'application avec
   * d'autres variables d'environnement.
   */
  static forRoot(options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          cache: true,
          // .env du dossier courant, puis celui de la racine du dépôt (développement).
          envFilePath: ['.env', '../../.env'],
          validate: validateEnv,
        }),
        LoggingModule,
        DatabaseModule,
        RedisModule,
        TerminusModule,
        ThrottlerModule.forRootAsync({
          inject: [ConfigService, REDIS],
          useFactory: (config: ConfigService<AppConfig, true>, redis: Redis) => ({
            throttlers: [
              {
                name: 'default',
                ttl: 60_000,
                limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
              },
            ],
            storage: new RedisThrottlerStorage(redis),
            errorMessage: DEFAULTS_BY_STATUS[429].message,
          }),
        }),
        AuditModule,
        AuthModule,
        AcademicModule,
        StorageModule,
        QueueModule,
        DocumentsModule,
        ...(options.imports ?? []),
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_PIPE, useFactory: createValidationPipe },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // Ordre d'exécution : limitation, origine (CSRF), puis session et permissions.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    };
  }
}
