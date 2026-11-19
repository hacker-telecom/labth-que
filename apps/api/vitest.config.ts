import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Tests de base de données : `npm run test:db` (PostgreSQL requis).
    exclude: ['test/db/**', 'node_modules/**', 'dist/**'],
  },
});
