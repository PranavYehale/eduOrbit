/**
 * Background worker: email outbox delivery, deadline reminders, quiz auto-submission and
 * abandoned-upload cleanup. Run as a separate process (`pnpm --filter @eduorbit/api worker`).
 * Uses a Postgres advisory lock so multiple worker replicas never run the same cycle concurrently.
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from './app.module';
import type { Db } from './db/client';
import { DB } from './db/db.module';
import { FilesService } from './files/files.service';
import { NotificationsService } from './notifications/notifications.service';
import { QuizzesService } from './quizzes/quizzes.service';
import { runAll } from './worker/jobs';

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 30_000);

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const db = app.get<Db>(DB);
  const deps = { db, files: app.get(FilesService), quizzes: app.get(QuizzesService), notifications: app.get(NotificationsService) };
  const log = new Logger('Worker');
  log.log(`Worker started (every ${INTERVAL_MS / 1000}s)`);
  let stopping = false;
  const tick = async () => {
    const lock = await db.execute<{ ok: boolean }>(sql`select pg_try_advisory_lock(424242) as ok`);
    if (!lock.rows[0].ok) return;
    try {
      const r = await runAll(deps);
      if (Object.values(r).some((v) => v !== 0)) log.log(JSON.stringify(r));
    } finally {
      await db.execute(sql`select pg_advisory_unlock(424242)`);
    }
  };
  const loop = async () => {
    while (!stopping) {
      await tick().catch((e) => log.error(e));
      await new Promise((r) => setTimeout(r, INTERVAL_MS));
    }
  };
  process.on('SIGTERM', () => (stopping = true));
  process.on('SIGINT', () => (stopping = true));
  await loop();
  await app.close();
}
main();
