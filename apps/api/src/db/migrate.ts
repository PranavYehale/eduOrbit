/* Applies pending SQL migrations from ./drizzle. Safe to run repeatedly. */
import 'dotenv/config';
import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, createPool } from './client';

async function main() {
  const pool = createPool();
  const db = createDb(pool);
  const folder = path.resolve(__dirname, '../../drizzle');
  await migrate(db, { migrationsFolder: folder });
  console.log(`Migrations applied from ${folder}`);
  await pool.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
