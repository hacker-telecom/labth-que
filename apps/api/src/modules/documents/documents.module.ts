import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { AppConfig } from '../../config/env.js';
import { DocumentsAdminController, DocumentsController, ReportsAdminController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [
    // Fichiers gardés en mémoire (taille bornée) : jamais écrits sur le disque de l'API.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => ({
        limits: { fileSize: config.get('UPLOAD_MAX_MB', { infer: true }) * 1024 * 1024, files: 1, fields: 20, fieldSize: 10_000 },
      }),
    }),
  ],
  controllers: [DocumentsController, DocumentsAdminController, ReportsAdminController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
