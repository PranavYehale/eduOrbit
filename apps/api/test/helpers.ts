import type { INestApplication } from '@nestjs/common';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { createApp } from '../src/app.factory';
import { createDb, createPool } from '../src/db/client';
import { DEMO_PASSWORD, seedDemo, seedRoles } from '../src/db/seed';

export type Seed = Awaited<ReturnType<typeof seedDemo>>;

/** Drops and recreates the test database schema, runs migrations, seeds roles + demo data. */
export async function resetDatabase(): Promise<Seed> {
  const pool = createPool(process.env.DATABASE_URL);
  const db = createDb(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../drizzle') });
  await seedRoles(db);
  const seed = await seedDemo(db, { log: false });
  await pool.end();
  return seed;
}

export async function bootApp(): Promise<INestApplication> {
  const app = await createApp({ logger: false });
  await app.init();
  return app;
}

export interface Client {
  csrf: string;
  get(url: string): request.Test;
  post(url: string, body?: object): request.Test;
  put(url: string, body?: object): request.Test;
  patch(url: string, body?: object): request.Test;
  delete(url: string): request.Test;
  upload(url: string, fields: Record<string, string>, file: { name: string; content: Buffer }): request.Test;
}

export async function login(app: INestApplication, email: string, password = DEMO_PASSWORD): Promise<Client> {
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post('/api/v1/auth/login').send({ identifier: email, password });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  const csrf = res.body.csrfToken as string;
  const v = (u: string) => `/api/v1${u}`;
  return {
    csrf,
    get: (u) => agent.get(v(u)),
    post: (u, b) => agent.post(v(u)).set('x-csrf-token', csrf).send(b ?? {}),
    put: (u, b) => agent.put(v(u)).set('x-csrf-token', csrf).send(b ?? {}),
    patch: (u, b) => agent.patch(v(u)).set('x-csrf-token', csrf).send(b ?? {}),
    delete: (u) => agent.delete(v(u)).set('x-csrf-token', csrf),
    upload: (u, fields, file) => {
      let r = agent.post(v(u)).set('x-csrf-token', csrf);
      for (const [k, val] of Object.entries(fields)) r = r.field(k, val);
      return r.attach('file', file.content, file.name);
    },
  };
}

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
export const emails = {
  student: 'student@demo.eduorbit.local',
  student2: 'diya.kale@demo.eduorbit.local',
  faculty: 'faculty@demo.eduorbit.local',
  faculty2: 'faculty2@demo.eduorbit.local',
  hod: 'hod.comp@demo.eduorbit.local',
  evaluator: 'evaluator@demo.eduorbit.local',
  admin: 'admin@demo.eduorbit.local',
};
