import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://eduorbit:eduorbit@localhost:5432/eduorbit' },
  strict: true,
  verbose: false,
});
