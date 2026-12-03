import { Logger } from '@nestjs/common';
import { and, asc, eq, lt, sql } from 'drizzle-orm';
import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../config';
import type { Db } from '../db/client';
import { emailOutbox } from '../db/schema';
import type { FilesService } from '../files/files.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { QuizzesService } from '../quizzes/quizzes.service';

const log = new Logger('Worker');
const MAX_ATTEMPTS = 5;

let transport: Transporter | null = null;
function mailer(): Transporter | null {
  if ((process.env.EMAIL_DRIVER ?? 'log') !== 'smtp') return null;
  // NOTE: SMTP delivery uses nodemailer and has not been tested against a live server in this repository.
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

/** Delivers queued emails with retry + backoff. A failure never affects the academic action that queued it. */
export async function deliverEmails(db: Db, batch = 50) {
  const rows = await db
    .select()
    .from(emailOutbox)
    .where(and(eq(emailOutbox.status, 'PENDING'), lt(emailOutbox.attempts, MAX_ATTEMPTS), sql`${emailOutbox.createdAt} < now() - (${emailOutbox.attempts} * interval '2 minutes')`))
    .orderBy(asc(emailOutbox.createdAt))
    .limit(batch);
  let sent = 0;
  for (const m of rows) {
    try {
      const t = mailer();
      if (t) await t.sendMail({ from: config.email.from, to: m.to, subject: m.subject, text: m.body });
      else log.log(`[email:log] to=${m.to} subject="${m.subject}"\n${m.body}`);
      await db.update(emailOutbox).set({ status: 'SENT', sentAt: new Date(), attempts: m.attempts + 1 }).where(eq(emailOutbox.id, m.id));
      sent++;
    } catch (e) {
      const attempts = m.attempts + 1;
      await db.update(emailOutbox).set({ attempts, lastError: (e as Error).message.slice(0, 500), status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING' }).where(eq(emailOutbox.id, m.id));
    }
  }
  return sent;
}

/** One reminder per student per assignment, ~24h before the deadline, only if not yet submitted. */
export async function deadlineReminders(db: Db, notifications: NotificationsService) {
  const due = await db.execute<{ assignment_id: string; title: string; offering_title: string; user_id: string; due_at: Date }>(sql`
    select a.id as assignment_id, a.title, o.title as offering_title, e.user_id, a.due_at
    from assignments a
    join course_offerings o on o.id = a.offering_id and o.status = 'PUBLISHED'
    join enrollments e on e.offering_id = a.offering_id and e.status = 'ACTIVE'
    where a.status = 'PUBLISHED' and a.due_at between now() and now() + interval '24 hours'
      and not exists (select 1 from submissions s where s.assignment_id = a.id and s.student_id = e.user_id and s.attempt_count > 0 and s.status <> 'RETURNED')
      and not exists (select 1 from notifications n where n.user_id = e.user_id and n.type = 'assignment.reminder' and n.link = '/student/assignments/' || a.id)
    limit 2000`);
  const byAssignment = new Map<string, typeof due.rows>();
  for (const r of due.rows) byAssignment.set(r.assignment_id, [...(byAssignment.get(r.assignment_id) ?? []), r]);
  for (const [aid, list] of byAssignment)
    await notifications.notify({
      userIds: list.map((r) => r.user_id),
      type: 'assignment.reminder',
      title: `Due soon: ${list[0].title}`,
      body: `Due ${new Date(list[0].due_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST · ${list[0].offering_title}`,
      link: `/student/assignments/${aid}`,
      email: true,
    });
  return due.rows.length;
}

export async function runAll(deps: { db: Db; files: FilesService; quizzes: QuizzesService; notifications: NotificationsService }) {
  const results: Record<string, number | string> = {};
  for (const [name, fn] of Object.entries({
    emails: () => deliverEmails(deps.db),
    quizSweep: () => deps.quizzes.sweepExpired(),
    reminders: () => deadlineReminders(deps.db, deps.notifications),
    fileCleanup: () => deps.files.cleanupAbandoned(),
  })) {
    try {
      results[name] = await fn();
    } catch (e) {
      results[name] = `error: ${(e as Error).message}`;
      log.error(`${name} failed: ${(e as Error).message}`);
    }
  }
  return results;
}
