/** Comptes et paramètres des tests de bout en bout (base dédiée, recréée à chaque exécution). */
const pgAdminUrl = process.env.E2E_PG_ADMIN_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
const ownerPassword = process.env.AUBE_OWNER_PASSWORD ?? 'dev_owner_pw';
const appPassword = process.env.AUBE_APP_PASSWORD ?? 'dev_app_pw';
const dbName = 'aube_web_e2e';
const host = new URL(pgAdminUrl).host;

export const E2E = {
  pgAdminUrl,
  dbName,
  ownerPassword,
  appPassword,
  ownerUrl: `postgres://aube_owner:${encodeURIComponent(ownerPassword)}@${host}/${dbName}`,
  appUrl: `postgres://aube_app:${encodeURIComponent(appPassword)}@${host}/${dbName}`,
  redisUrl: process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/14',
};

export const ACCOUNTS = {
  admin: {
    email: 'admin.portail@exemple.bf',
    password: 'Administrateur-portail-2026',
    firstName: 'Mariam',
    lastName: 'Kaboré',
  },
  student: {
    email: 'etudiant.portail@exemple.bf',
    password: 'Etudiant-portail-2026',
    firstName: 'Ousmane',
    lastName: 'Zongo',
  },
};
