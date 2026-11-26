import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { hashIp, requestIdOf, userAgentOf } from '../../common/http/client.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../database/client.js';
import { auditLogs } from '../../database/schema/index.js';
import { DATABASE } from '../../infra/database/database.module.js';

/** Exécuteur de requêtes : la base, ou une transaction en cours. */
type Executor = Pick<Database, 'insert'>;

export interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
}

/**
 * Journal des opérations sensibles (table audit_logs, en ajout seul).
 * Passer la transaction en cours (`tx`) pour que l'entrée soit écrite si et
 * seulement si l'opération elle-même est validée.
 */
@Injectable()
export class AuditService {
  private readonly salt: string;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    config: ConfigService<AppConfig, true>,
  ) {
    this.salt = config.get('IP_HASH_SALT', { infer: true });
  }

  async record(entry: AuditEntry, req: Request, tx: Executor = this.db): Promise<void> {
    await tx.insert(auditLogs).values({
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      before: entry.before ?? null,
      after: entry.after ?? null,
      ipHash: hashIp(req.ip, this.salt),
      userAgent: userAgentOf(req),
      requestId: requestIdOf(req),
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
