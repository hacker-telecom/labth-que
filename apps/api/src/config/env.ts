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

    /** Origine publique du portail (ex. https://archives.aube-nouvelle.bf) : contrôle CSRF. */
    APP_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
    /** Sel secret pour hacher les adresses IP (journaux, signalements). 32 caractères au moins. */
    IP_HASH_SALT: z.string().min(32, '32 caractères au moins').optional(),
    /** Échecs de connexion tolérés par compte et par adresse IP, sur 15 minutes. */
    LOGIN_MAX_FAILURES: z.coerce.number().int().min(1).max(100).default(10),
    /** Tentatives de connexion par adresse IP sur 15 minutes (large : NAT du campus). */
    LOGIN_RATE_LIMIT_PER_IP: z.coerce.number().int().min(1).default(100),
    /** Stockage des fichiers : MinIO ou tout service compatible S3. */
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'nom de compartiment S3 invalide').default('aube-archives'),
    S3_ACCESS_KEY_ID: z.string().min(1).default('aube-dev'),
    S3_SECRET_ACCESS_KEY: z.string().min(1).default('aube-dev-secret'),
    S3_FORCE_PATH_STYLE: booleanString.default(true),
    /** Taille maximale d'un fichier déposé, en mégaoctets. */
    UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(200).default(25),
    /** Antivirus ClamAV (clamd). Obligatoire en production. */
    CLAMAV_HOST: z.string().min(1).optional(),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    /** Langues de l'OCR (Tesseract). */
    OCR_LANGUAGES: z.string().regex(/^[a-z_]+(\+[a-z_]+)*$/).default('fra+eng'),
    /** Au-delà, un PDF scanné n'est pas passé à l'OCR (protection du processeur). */
    OCR_MAX_PAGES: z.coerce.number().int().min(1).max(500).default(60),
    /** Traitements de fichiers menés en parallèle par chaque worker. */
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
    /** Durée d'inactivité au-delà de laquelle une session expire (jours). */
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    /** Durée de vie maximale d'une session, même active (jours). */
    SESSION_MAX_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    for (const key of ['APP_ORIGIN', 'IP_HASH_SALT', 'CLAMAV_HOST'] as const) {
      if (!env[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'obligatoire en production' });
      }
    }
    if (env.S3_ACCESS_KEY_ID === 'aube-dev' || env.S3_SECRET_ACCESS_KEY === 'aube-dev-secret') {
      ctx.addIssue({ code: 'custom', path: ['S3_SECRET_ACCESS_KEY'], message: 'identifiants de développement interdits en production' });
    }
    if (env.APP_ORIGIN && !env.APP_ORIGIN.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'doit être en HTTPS en production' });
    }
    const user = decodeURIComponent(new URL(env.DATABASE_URL).username);
    if (FORBIDDEN_RUNTIME_DB_USERS.has(user)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: `le rôle « ${user} » ne doit pas être utilisé par l'API en production (utiliser aube_app)`,
      });
    }
  })
  .transform((env) => {
    const isProduction = env.NODE_ENV === 'production';
    return {
      ...env,
      SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? !isProduction,
      APP_ORIGIN: (env.APP_ORIGIN ?? 'http://localhost:3001').replace(/\/$/, ''),
      // Hors production uniquement (la production l'exige, voir ci-dessus).
      IP_HASH_SALT: env.IP_HASH_SALT ?? 'developpement-uniquement-sel-non-secret-0000',
      /** Cookies `Secure` et préfixe `__Host-` : HTTPS obligatoire. */
      SECURE_COOKIES: isProduction,
    };
  });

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
