import { defineConfig } from 'drizzle-kit';

/**
 * Utilisé uniquement en développement pour générer les migrations SQL à
 * partir du schéma (`npm run db:generate`). L'application des migrations
 * passe par `src/database/migrate.ts`, avec le rôle propriétaire du schéma.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './src/database/migrations',
  dbCredentials: {
    url: process.env.DATABASE_MIGRATION_URL ?? '',
  },
  strict: true,
  verbose: true,
});
