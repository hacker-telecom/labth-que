import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './infra/database/database.module.js';
import { StorageModule } from './infra/storage/storage.service.js';
import { IngestionProcessor } from './modules/ingestion/ingestion.processor.js';
import { IngestionWorker } from './modules/ingestion/ingestion.worker.js';

/** Processus worker : traitements de fichiers, sans serveur HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot({ isGlobal: true, cache: true, envFilePath: ['.env', '../../.env'], validate: validateEnv }),
        DatabaseModule,
        StorageModule,
      ],
      providers: [IngestionProcessor, IngestionWorker],
    };
  }
}
