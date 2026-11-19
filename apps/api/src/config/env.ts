import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const commaList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

/** Rôles PostgreSQL qui ne doivent jamais servir à l'API en production. */
const FORBIDDEN_RUNTIME_DB_USERS = new Set(['aube_owner', 'postgres']);

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),

    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Nombre de proxys de confiance devant l'API (Nginx = 1). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
    /** Origines autorisées en CORS, séparées par des virgules. Vide = même origine uniquement. */
    CORS_ORIGINS: commaList,
    /** Documentation Swagger : activée par défaut hors production. */
    SWAGGER_ENABLED: booleanString.optional(),
    JSON_BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/, 'format attendu : 100kb, 1mb…')
      .default('1mb'),
    /** Requêtes autorisées par minute et par adresse IP (limite générale). */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(300),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    const user = decodeURIComponent(new URL(env.DATABASE_URL).username);
    if (FORBIDDEN_RUNTIME_DB_USERS.has(user)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: `le rôle « ${user} » ne doit pas être utilisé par l'API en production (utiliser aube_app)`,
      });
    }
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
  }));

export type AppConfig = z.output<typeof envSchema>;

/**
 * Valide les variables d'environnement au démarrage. En cas d'erreur, liste
 * les variables fautives SANS leur valeur (elles peuvent contenir des secrets).
 */
export function validateEnv(raw: Record<string, unknown>): AppConfig {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.') || '(racine)'} : ${issue.message}`,
  );
  throw new Error(`Configuration invalide :\n${lines.join('\n')}`);
}
