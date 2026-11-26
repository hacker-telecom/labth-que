import { defineConfig, devices } from '@playwright/test';
import { E2E } from './e2e/support/accounts';

/**
 * Tests de bout en bout du portail : API (compilée) + portail (build de
 * production) démarrés pour l'occasion, PostgreSQL et Redis requis.
 * Navigateur : Google Chrome installé sur la machine (canal « chrome »), ce
 * qui évite de télécharger un navigateur de test.
 */
const apiEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  LOG_LEVEL: 'warn',
  DATABASE_URL: E2E.appUrl,
  REDIS_URL: E2E.redisUrl,
  APP_ORIGIN: 'http://localhost:3001',
  LOGIN_RATE_LIMIT_PER_IP: '1000',
};

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3001',
    channel: 'chrome',
    locale: 'fr-FR',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'bureau', use: { viewport: { width: 1440, height: 900 } } },
    // Le parcours d'administration (données partagées) ne se joue qu'une fois, sur bureau.
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: 'chrome' }, testIgnore: /admin-structure/ },
  ],
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      url: 'http://localhost:3000/api/health/live',
      env: apiEnv,
      // Toujours un serveur neuf : il doit pointer sur la base de test.
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npx next start --port 3001',
      url: 'http://localhost:3001',
      env: { API_INTERNAL_URL: 'http://localhost:3000', NEXT_TELEMETRY_DISABLED: '1' },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
