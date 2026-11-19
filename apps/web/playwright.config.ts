import { defineConfig, devices } from '@playwright/test';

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
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgres://aube_app:dev_app_pw@localhost:5432/aube',
  REDIS_URL: process.env.E2E_REDIS_URL ?? 'redis://localhost:6379',
};

export default defineConfig({
  testDir: './e2e',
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
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      url: 'http://localhost:3000/api/health/live',
      env: apiEnv,
      reuseExistingServer: !process.env.CI,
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
