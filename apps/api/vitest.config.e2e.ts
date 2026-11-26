import { defineConfig } from 'vitest/config';

/** Tests de bout en bout de l'API : PostgreSQL et Redis réels requis. */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/e2e/**/*.e2e-spec.ts'],
    globalSetup: ['test/e2e/global-setup.ts'],
    // OCR et conversions réels : certains tests attendent le worker.
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
