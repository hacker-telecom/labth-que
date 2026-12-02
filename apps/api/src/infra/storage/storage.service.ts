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
 * Stockage des fichiers dans un service compatible S3 (SeaweedFS, Garage, S3 hébergé…).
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

  /** Résolue quand le compartiment existe ; recréée à la demande après un échec. */
  private bucketReady?: Promise<void>;

  /**
   * Au démarrage, le stockage peut ne pas encore répondre (conteneurs lancés
   * ensemble) : l'API démarre quand même, et le compartiment est vérifié (ou
   * créé) en arrière-plan, avec de nouvelles tentatives.
   */
  onModuleInit(): void {
    this.bucketReady = this.ensureBucket();
    this.bucketReady.catch((error: unknown) => {
      this.bucketReady = undefined;
      this.logger.error({ err: error }, 'Stockage S3 injoignable : nouvelle vérification au prochain dépôt');
    });
  }

  /** Vérifie que le compartiment existe, le crée sinon. Réessaie tant que le service ne répond pas. */
  async ensureBucket(attempts = 30, baseDelayMs = 500): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
        return;
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404) {
          await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
          this.logger.log(`Compartiment « ${this.bucket} » créé`);
          return;
        }
        if (attempt >= attempts) throw error;
        await new Promise((resolve) => setTimeout(resolve, Math.min(baseDelayMs * 2 ** (attempt - 1), 5_000)));
      }
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    // Premier dépôt avant la fin de la vérification de démarrage : on l'attend.
    this.bucketReady ??= this.ensureBucket(3);
    await this.bucketReady.catch((error: unknown) => {
      this.bucketReady = undefined;
      throw error;
    });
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
