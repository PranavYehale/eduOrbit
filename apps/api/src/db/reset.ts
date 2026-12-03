/* DEVELOPMENT ONLY: drops all data, re-applies migrations and seeds demo data. Refuses to run in production. */
import 'dotenv/config';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, createPool } from './client';
import { seedDemo, seedRoles } from './seed';

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('db:reset is disabled in production');
  const pool = createPool();
  const db = createDb(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });
  await seedRoles(db);
  await seedDemo(db);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
