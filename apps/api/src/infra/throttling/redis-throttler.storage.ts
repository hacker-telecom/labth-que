import { Logger } from '@nestjs/common';
import {
  type ThrottlerStorage,
  ThrottlerStorageService,
} from '@nestjs/throttler';
import type { Redis } from 'ioredis';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/**
 * Compteur atomique à fenêtre fixe.
 * KEYS[1] = compteur, KEYS[2] = blocage ; ARGV = ttl (ms), limite, durée de blocage (ms).
 * Retour : { hits, ttl restant du compteur (ms), bloqué (0/1), ttl restant du blocage (ms) }.
 * Au moment du blocage, le compteur est remis à zéro (même comportement que
 * le stockage en mémoire de @nestjs/throttler).
 */
const INCREMENT_SCRIPT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  return { tonumber(ARGV[2]) + 1, 0, 1, blockTtl }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local hitsTtl = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  redis.call('DEL', KEYS[1])
  return { hits, hitsTtl, 1, tonumber(ARGV[3]) }
end
return { hits, hitsTtl, 0, 0 }
`;

const KEY_PREFIX = 'aube:throttle:';

/**
 * Stockage Redis pour @nestjs/throttler : les limites sont partagées entre
 * toutes les instances de l'API.
 *
 * Si Redis est injoignable, on se replie sur un stockage en mémoire (limite
 * appliquée par instance) plutôt que de bloquer ou de laisser passer sans
 * aucune limite. La panne est journalisée et visible sur /health/ready.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger('Limitation des requêtes');
  private readonly fallback = new ThrottlerStorageService();
  private lastFallbackLog = 0;

  constructor(private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `${KEY_PREFIX}${throttlerName}:${key}`;
    try {
      const [hits, hitsTtl, blocked, blockTtl] = (await this.redis.eval(
        INCREMENT_SCRIPT,
        2,
        `${base}:hits`,
        `${base}:block`,
        ttl,
        limit,
        blockDuration,
      )) as [number, number, number, number];
      return {
        totalHits: hits,
        timeToExpire: Math.max(0, Math.ceil(hitsTtl / 1000)),
        isBlocked: blocked === 1,
        timeToBlockExpire: Math.max(0, Math.ceil(blockTtl / 1000)),
      };
    } catch (error) {
      if (Date.now() - this.lastFallbackLog > 30_000) {
        this.lastFallbackLog = Date.now();
        this.logger.error(
          { err: error },
          'Redis indisponible : limitation des requêtes en mémoire locale',
        );
      }
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }

  onApplicationShutdown(): void {
    this.fallback.onApplicationShutdown();
  }
}
