import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../../config/env.js';
import { REDIS } from '../../infra/redis/redis.module.js';

const WINDOW_MS = 15 * 60_000;

/**
 * Échecs de connexion comptés par couple (compte, adresse IP).
 *
 * Une limite par IP seule ne convient pas à une université : des centaines
 * d'étudiants partagent souvent la même adresse publique (NAT du campus). On
 * bloque donc un compte depuis une adresse après LOGIN_MAX_FAILURES échecs
 * en 15 minutes ; une connexion réussie remet le compteur à zéro.
 * Redis indisponible : le contrôle est sauté (journalisé), la limite
 * générale par IP de @nestjs/throttler s'applique toujours.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly logger = new Logger('Tentatives de connexion');
  private readonly maxFailures: number;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<AppConfig, true>,
  ) {
    this.maxFailures = config.get('LOGIN_MAX_FAILURES', { infer: true });
  }

  private key(email: string, ipHash: string | null): string {
    const digest = createHash('sha256').update(`${email}\u0000${ipHash ?? ''}`).digest('hex');
    return `aube:login-failures:${digest}`;
  }

  /** Secondes restantes avant de pouvoir réessayer, ou 0 si autorisé. */
  async retryAfter(email: string, ipHash: string | null): Promise<number> {
    try {
      const key = this.key(email, ipHash);
      const [failures, ttl] = await Promise.all([this.redis.get(key), this.redis.pttl(key)]);
      return Number(failures ?? 0) >= this.maxFailures ? Math.max(1, Math.ceil(ttl / 1000)) : 0;
    } catch (error) {
      this.logger.warn({ err: error }, 'Compteur d’échecs indisponible');
      return 0;
    }
  }

  async recordFailure(email: string, ipHash: string | null): Promise<void> {
    try {
      const key = this.key(email, ipHash);
      const failures = await this.redis.incr(key);
      if (failures === 1) await this.redis.pexpire(key, WINDOW_MS);
    } catch (error) {
      this.logger.warn({ err: error }, 'Compteur d’échecs indisponible');
    }
  }

  async reset(email: string, ipHash: string | null): Promise<void> {
    try {
      await this.redis.del(this.key(email, ipHash));
    } catch {
      // Sans conséquence : le compteur expire de lui-même.
    }
  }
}
