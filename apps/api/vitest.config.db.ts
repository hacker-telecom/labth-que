import { defineConfig } from 'vitest/config';

/** Tests d'intégration de la base (PostgreSQL réel requis). */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/db/**/*.spec.ts'],
    globalSetup: ['test/db/global-setup.ts'],
    // Une seule base partagée : les fichiers s'exécutent l'un après l'autre.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
