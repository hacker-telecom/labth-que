import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';
import { pingClamd } from '../../infra/antivirus/clamav.js';
import type { AppConfig } from '../../config/env.js';
import { INGESTION_QUEUE, type IngestionJob, QUEUE_PREFIX, queueConnection } from '../../infra/queue/queue.js';
import { IngestionProcessor } from './ingestion.processor.js';

/**
 * Consommateur de la file « ingestion ». Tourne dans le processus worker
 * (src/worker.ts), séparé de l'API : un OCR lourd ne ralentit jamais les
 * pages du site. Plusieurs workers peuvent tourner en parallèle.
 */
@Injectable()
export class IngestionWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Worker');
  private worker?: Worker<IngestionJob>;
  private stopped = false;
  /** Fin de l'attente de l'antivirus (pour les tests et l'arrêt). */
  ready?: Promise<void>;

  constructor(
    private readonly processor: IngestionProcessor,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * Le worker ne prend aucun fichier tant que l'antivirus ne répond pas :
   * au premier démarrage, ClamAV télécharge et charge ses signatures pendant
   * plusieurs minutes. Les dépôts faits entre-temps attendent dans la file.
   */
  onModuleInit(): void {
    this.ready = this.waitForAntivirus().then(() => {
      if (!this.stopped) this.start();
    });
  }

  private async waitForAntivirus(): Promise<void> {
    const host = this.config.get('CLAMAV_HOST', { infer: true });
    if (!host) return;
    const port = this.config.get('CLAMAV_PORT', { infer: true });
    for (let attempt = 1; !this.stopped; attempt++) {
      if (await pingClamd({ host, port })) {
        if (attempt > 1) this.logger.log('Antivirus prêt');
        return;
      }
      // Un message toutes les 30 secondes environ, pas à chaque essai.
      if (attempt % 15 === 1) this.logger.warn(`Antivirus pas encore prêt (${host}:${port}) : les fichiers attendent dans la file`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }

  private start(): void {
    this.worker = new Worker<IngestionJob>(
      INGESTION_QUEUE,
      async (job) => {
        const attempts = job.opts.attempts ?? 1;
        await this.processor.process(job.data, job.attemptsMade + 1 >= attempts);
      },
      {
        prefix: QUEUE_PREFIX,
        connection: queueConnection(this.config.get('REDIS_URL', { infer: true })),
        concurrency: this.config.get('WORKER_CONCURRENCY', { infer: true }),
        // Un OCR peut être long : le verrou doit tenir pendant tout le traitement.
        lockDuration: 10 * 60_000,
      },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error({ err: error, fileId: job?.data.fileId, attempt: job?.attemptsMade }, 'Tâche d’ingestion en échec'),
    );
    this.worker.on('completed', (job) => this.logger.log(`Fichier ${job.data.fileId} traité`));
    this.logger.log('Worker d’ingestion démarré');
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    // Termine les tâches en cours avant de s'arrêter.
    await this.worker?.close();
  }
}
