import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Global, Injectable, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/env.js';

export interface StoredObject {
  body: Readable;
  contentLength: number;
  contentRange?: string;
}

/**
 * Stockage des fichiers dans un service compatible S3 (MinIO en production).
 * Le compartiment n'est jamais public : tout fichier est servi par l'API,
 * qui vérifie la publication et l'analyse antivirus avant chaque envoi.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger('Stockage');
  private readonly client: S3Client;
  readonly bucket: string;

  constructor(config: ConfigService<AppConfig, true>) {
    this.bucket = config.get('S3_BUCKET', { infer: true });
    this.client = new S3Client({
      endpoint: config.get('S3_ENDPOINT', { infer: true }),
      region: config.get('S3_REGION', { infer: true }),
      forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
      credentials: {
        accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
        secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
      },
    });
  }

  /** Crée le compartiment s'il n'existe pas (premier démarrage). */
  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status !== 404) {
        // Stockage injoignable : l'API démarre, les dépôts échoueront avec une erreur claire.
        this.logger.error({ err: error }, 'Stockage S3 injoignable au démarrage');
        return;
      }
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Compartiment « ${this.bucket} » créé`);
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  /** Lecture, éventuellement partielle (`range` au format HTTP, ex. « bytes=0-1023 »). */
  async get(key: string, range?: string): Promise<StoredObject> {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: range }));
    return {
      body: result.Body as Readable,
      contentLength: Number(result.ContentLength ?? 0),
      contentRange: result.ContentRange,
    };
  }

  async getBuffer(key: string): Promise<Buffer> {
    const { body } = await this.get(key);
    const chunks: Buffer[] = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks);
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
