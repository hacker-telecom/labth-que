import { validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgres://aube_app:secret@localhost:5432/aube',
  REDIS_URL: 'redis://localhost:6379',
};
const production = {
  ...base,
  NODE_ENV: 'production',
  APP_ORIGIN: 'https://archives.exemple.bf',
  IP_HASH_SALT: 'x'.repeat(40),
  CLAMAV_HOST: 'clamav',
  S3_ACCESS_KEY_ID: 'aube-prod',
  S3_SECRET_ACCESS_KEY: 's'.repeat(40),
};

describe('Configuration', () => {
  it('applique les valeurs par défaut', () => {
    const env = validateEnv(base);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.TRUST_PROXY).toBe(1);
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.SWAGGER_ENABLED).toBe(true);
  });

  it('désactive Swagger par défaut en production', () => {
    expect(validateEnv(production).SWAGGER_ENABLED).toBe(false);
    expect(validateEnv({ ...production, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED).toBe(true);
  });

  it('découpe la liste des origines CORS', () => {
    expect(
      validateEnv({ ...base, CORS_ORIGINS: 'https://a.bf, https://b.bf' }).CORS_ORIGINS,
    ).toEqual(['https://a.bf', 'https://b.bf']);
  });

  it('refuse une configuration incomplète en listant les variables, sans leurs valeurs', () => {
    expect(() => validateEnv({ DATABASE_URL: 'mysql://root:topsecret@h/db' })).toThrow(
      /DATABASE_URL[\s\S]*REDIS_URL/,
    );
    try {
      validateEnv({ DATABASE_URL: 'mysql://root:topsecret@h/db' });
    } catch (error) {
      expect((error as Error).message).not.toContain('topsecret');
    }
  });

  it('refuse en production le rôle propriétaire ou superutilisateur pour l’API', () => {
    for (const user of ['aube_owner', 'postgres']) {
      expect(() =>
        validateEnv({ ...production, DATABASE_URL: `postgres://${user}:x@db:5432/aube` }),
      ).toThrow(/ne doit pas être utilisé par l'API en production/);
    }
  });

  it('exige en production l’origine HTTPS du portail et le sel des adresses IP', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/APP_ORIGIN[\s\S]*IP_HASH_SALT/);
    expect(() => validateEnv({ ...production, APP_ORIGIN: 'http://archives.exemple.bf' })).toThrow(/HTTPS/);
  });

  it('active les cookies sécurisés en production seulement', () => {
    expect(validateEnv(production).SECURE_COOKIES).toBe(true);
    expect(validateEnv(base).SECURE_COOKIES).toBe(false);
  });

  it('exige l’antivirus et de vrais identifiants de stockage en production', () => {
    const { CLAMAV_HOST: _c, ...withoutAntivirus } = production;
    expect(() => validateEnv(withoutAntivirus)).toThrow(/CLAMAV_HOST/);
    expect(() => validateEnv({ ...production, S3_SECRET_ACCESS_KEY: 'aube-dev-secret' })).toThrow(/développement interdits/);
    expect(validateEnv(base).CLAMAV_HOST).toBeUndefined();
  });
});
