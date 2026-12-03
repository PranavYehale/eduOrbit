import { Inject, Injectable } from '@nestjs/common';
import { announcementSchema, calendarEventSchema, PERMISSIONS, webinarSchema } from '@eduorbit/shared';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql, SQL } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { announcements, assignments, calendarEvents, courseStaff, enrollments, liveSessions, offerings, quizzes, sessionAttendance, users } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, forbidden, fullName, notFound } from '../common/http';
import { enrolledStudentIds } from '../common/queries';
import { NotificationsService } from '../notifications/notifications.service';

type AnnouncementInput = z.infer<typeof announcementSchema>;

/** Offerings the user learns in (ACTIVE/COMPLETED) and teaches (any staff role). */
export async function myOfferingIds(db: Db, userId: string) {
  const [learning, teaching] = await Promise.all([
    db.select({ id: enrollments.offeringId }).from(enrollments).innerJoin(offerings, eq(offerings.id, enrollments.offeringId)).where(and(eq(enrollments.userId, userId), inArray(enrollments.status, ['ACTIVE', 'COMPLETED']), sql`${offerings.status} <> 'DRAFT'`)),
    db.select({ id: courseStaff.offeringId }).from(courseStaff).where(eq(courseStaff.userId, userId)),
  ]);
  return { learning: learning.map((r) => r.id), teaching: [...new Set(teaching.map((r) => r.id))] };
}

@Injectable()
export class CommunicationService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────── Announcements ─────────
  async listAnnouncements(u: AuthUser, q: { offeringId?: string; limit: number }) {
    const now = new Date();
    const conds: SQL[] = [eq(announcements.institutionId, u.institutionId)];
    if (q.offeringId) {
      const a = await this.access.assertView(u, q.offeringId);
      conds.push(eq(announcements.offeringId, q.offeringId));
      if (!a.canManage) conds.push(eq(announcements.status, 'PUBLISHED'), or(isNull(announcements.expiresAt), gte(announcements.expiresAt, now))!);
    } else {
      const mine = await myOfferingIds(this.db, u.id);
      const isStudent = u.roles.includes('STUDENT');
      const isStaff = u.roles.some((r) => r !== 'STUDENT');
      const audiences: ('ALL' | 'STUDENTS' | 'FACULTY')[] = ['ALL', ...(isStudent ? (['STUDENTS'] as const) : []), ...(isStaff ? (['FACULTY'] as const) : [])];
      const ids = [...mine.learning, ...mine.teaching];
      conds.push(eq(announcements.status, 'PUBLISHED'), or(isNull(announcements.expiresAt), gte(announcements.expiresAt, now))!);
      conds.push(or(and(isNull(announcements.offeringId), inArray(announcements.audience, audiences)), ids.length ? inArray(announcements.offeringId, ids) : sql`false`)!);
    }
    const rows = await this.db
      .select({ a: announcements, author: { firstName: users.firstName, lastName: users.lastName }, offeringTitle: offerings.title })
      .from(announcements)
      .innerJoin(users, eq(users.id, announcements.authorId))
      .leftJoin(offerings, eq(offerings.id, announcements.offeringId))
      .where(and(...conds))
      .orderBy(desc(announcements.isPinned), desc(sql`coalesce(${announcements.publishedAt}, ${announcements.createdAt})`))
      .limit(q.limit);
    return rows.map((r) => ({ ...r.a, authorName: fullName(r.author), offeringTitle: r.offeringTitle, canEdit: r.a.authorId === u.id || u.permissions.has(PERMISSIONS.ANNOUNCEMENTS_INSTITUTION) }));
  }

  async createAnnouncement(u: AuthUser, b: AnnouncementInput) {
    let offeringTitle: string | null = null;
    if (b.offeringId) {
      const a = await this.access.assertManage(u, b.offeringId);
      offeringTitle = a.offering.title;
    } else if (!u.permissions.has(PERMISSIONS.ANNOUNCEMENTS_INSTITUTION)) throw forbidden('Only administrators and HODs can post institution-wide announcements');
    const now = new Date();
    const [row] = await this.db
      .insert(announcements)
      .values({ institutionId: u.institutionId, offeringId: b.offeringId, authorId: u.id, title: b.title, body: b.body, audience: b.offeringId ? 'COURSE' : b.audience, isPinned: b.isPinned, status: b.publish ? 'PUBLISHED' : 'DRAFT', publishedAt: b.publish ? now : null, expiresAt: b.expiresAt })
      .returning();
    await this.audit.log({ actorId: u.id, action: 'announcement.created', entityType: 'Announcement', entityId: row.id, after: row });
    if (b.publish) await this.fanOut(u, row, offeringTitle);
    return row;
  }

  private async fanOut(u: AuthUser, row: typeof announcements.$inferSelect, offeringTitle: string | null) {
    let ids: string[];
    if (row.offeringId) ids = await enrolledStudentIds(this.db, row.offeringId);
    else {
      const roleFilter = row.audience === 'STUDENTS' ? sql`r.key = 'STUDENT'` : row.audience === 'FACULTY' ? sql`r.key <> 'STUDENT'` : sql`true`;
      const res = await this.db.execute<{ id: string }>(sql`select distinct u.id from users u join user_roles ur on ur.user_id = u.id join roles r on r.id = ur.role_id where u.institution_id = ${u.institutionId} and u.status = 'ACTIVE' and ${roleFilter}`);
      ids = res.rows.map((r) => r.id);
    }
    await this.notifications.notify({ userIds: ids.filter((x) => x !== u.id), type: 'announcement', title: row.title, body: offeringTitle ?? 'Institution announcement', link: row.offeringId ? `/student/courses/${row.offeringId}/announcements` : '/announcements' });
  }

  async updateAnnouncement(u: AuthUser, id: string, b: AnnouncementInput) {
    const [before] = await this.db.select().from(announcements).where(and(eq(announcements.id, id), eq(announcements.institutionId, u.institutionId)));
    if (!before) throw notFound('Announcement');
    if (before.authorId !== u.id && !u.permissions.has(PERMISSIONS.ANNOUNCEMENTS_INSTITUTION)) {
      if (!before.offeringId) throw forbidden();
      await this.access.assertManage(u, before.offeringId);
    }
    const publishNow = b.publish && before.status === 'DRAFT';
    const [row] = await this.db
      .update(announcements)
      .set({ title: b.title, body: b.body, isPinned: b.isPinned, expiresAt: b.expiresAt, audience: before.offeringId ? 'COURSE' : b.audience, status: b.publish ? 'PUBLISHED' : 'DRAFT', publishedAt: publishNow ? new Date() : before.publishedAt })
      .where(eq(announcements.id, id))
      .returning();
    await this.audit.log({ actorId: u.id, action: 'announcement.updated', entityType: 'Announcement', entityId: id, before, after: row });
    if (publishNow) await this.fanOut(u, row, null);
    return row;
  }

  async deleteAnnouncement(u: AuthUser, id: string) {
    const [before] = await this.db.select().from(announcements).where(and(eq(announcements.id, id), eq(announcements.institutionId, u.institutionId)));
    if (!before) throw notFound('Announcement');
    if (before.authorId !== u.id && !u.permissions.has(PERMISSIONS.ANNOUNCEMENTS_INSTITUTION)) {
      if (!before.offeringId) throw forbidden();
      await this.access.assertManage(u, before.offeringId);
    }
    await this.db.delete(announcements).where(eq(announcements.id, id));
    await this.audit.log({ actorId: u.id, action: 'announcement.deleted', entityType: 'Announcement', entityId: id, before });
    return { ok: true };
  }

  // ───────── Calendar ─────────
  async calendar(u: AuthUser, q: { from: Date; to: Date; offeringId?: string }) {
    if (q.to.getTime() - q.from.getTime() > 400 * 86_400_000) throw badRequest('Choose a range of at most one year');
    const mine = await myOfferingIds(this.db, u.id);
    let learning = mine.learning;
    let teaching = mine.teaching;
    if (q.offeringId) {
      await this.access.assertView(u, q.offeringId);
      learning = learning.filter((x) => x === q.offeringId);
      teaching = teaching.filter((x) => x === q.offeringId);
    }
    const all = [...new Set([...learning, ...teaching])];
    const inRange = (start: typeof calendarEvents.startAt, end: typeof calendarEvents.endAt) => and(lte(start, q.to), gte(end, q.from));
    const events: { id: string; title: string; type: string; startAt: Date; endAt: Date; allDay: boolean; offeringId: string | null; offeringTitle?: string | null; link?: string; description?: string | null; editable?: boolean }[] = [];
    const custom = await this.db
      .select({ e: calendarEvents, offeringTitle: offerings.title })
      .from(calendarEvents)
      .leftJoin(offerings, eq(offerings.id, calendarEvents.offeringId))
      .where(
        and(
          eq(calendarEvents.institutionId, u.institutionId),
          inRange(calendarEvents.startAt, calendarEvents.endAt),
          q.offeringId
            ? eq(calendarEvents.offeringId, q.offeringId)
            : or(and(isNull(calendarEvents.offeringId), isNull(calendarEvents.ownerId)), eq(calendarEvents.ownerId, u.id), all.length ? inArray(calendarEvents.offeringId, all) : sql`false`),
        ),
      );
    for (const r of custom)
      events.push({ id: r.e.id, title: r.e.title, type: r.e.type, startAt: r.e.startAt, endAt: r.e.endAt, allDay: r.e.allDay, offeringId: r.e.offeringId, offeringTitle: r.offeringTitle, description: r.e.description, editable: r.e.createdById === u.id });
    if (all.length) {
      const asg = await this.db
        .select({ a: assignments, offeringTitle: offerings.title })
        .from(assignments)
        .innerJoin(offerings, eq(offerings.id, assignments.offeringId))
        .where(and(inArray(assignments.offeringId, all), inArray(assignments.status, ['PUBLISHED', 'CLOSED']), gte(assignments.dueAt, q.from), lte(assignments.dueAt, q.to)));
      for (const r of asg) {
        const teach = teaching.includes(r.a.offeringId);
        events.push({ id: `asg-${r.a.id}`, title: `Due: ${r.a.title}`, type: 'DEADLINE', startAt: r.a.dueAt, endAt: r.a.dueAt, allDay: false, offeringId: r.a.offeringId, offeringTitle: r.offeringTitle, link: teach ? `/faculty/assignments/${r.a.id}` : `/student/assignments/${r.a.id}` });
      }
      const qz = await this.db
        .select({ q: quizzes, offeringTitle: offerings.title })
        .from(quizzes)
        .innerJoin(offerings, eq(offerings.id, quizzes.offeringId))
        .where(and(inArray(quizzes.offeringId, all), inArray(quizzes.status, ['PUBLISHED', 'CLOSED']), lte(quizzes.startAt, q.to), gte(quizzes.endAt, q.from)));
      for (const r of qz) events.push({ id: `quiz-${r.q.id}`, title: `Quiz: ${r.q.title}`, type: 'EXAM', startAt: r.q.startAt, endAt: r.q.endAt, allDay: false, offeringId: r.q.offeringId, offeringTitle: r.offeringTitle, link: teaching.includes(r.q.offeringId) ? `/faculty/courses/${r.q.offeringId}/quizzes` : `/student/quizzes/${r.q.id}` });
      const ses = await this.db
        .select({ s: liveSessions, offeringTitle: offerings.title })
        .from(liveSessions)
        .innerJoin(offerings, eq(offerings.id, liveSessions.offeringId))
        .where(and(inArray(liveSessions.offeringId, all), lte(liveSessions.startAt, q.to), gte(liveSessions.endAt, q.from), sql`${liveSessions.status} <> 'CANCELLED'`));
      for (const r of ses)
        events.push({ id: `ses-${r.s.id}`, title: `${r.s.type === 'WEBINAR' ? 'Webinar' : 'Session'}: ${r.s.title}`, type: r.s.type === 'WEBINAR' ? 'WEBINAR' : 'LECTURE', startAt: r.s.startAt, endAt: r.s.endAt, allDay: false, offeringId: r.s.offeringId, offeringTitle: r.offeringTitle, link: teaching.includes(r.s.offeringId) ? `/faculty/courses/${r.s.offeringId}/sessions` : `/student/courses/${r.s.offeringId}/sessions` });
    }
    return events.sort((a, b) => +a.startAt - +b.startAt);
  }

  async createEvent(u: AuthUser, b: z.infer<typeof calendarEventSchema>) {
    let ownerId: string | null = null;
    if (b.offeringId) await this.access.assertManage(u, b.offeringId);
    else if (b.type === 'PERSONAL') ownerId = u.id;
    else if (!u.permissions.has(PERMISSIONS.ANNOUNCEMENTS_INSTITUTION) && !u.permissions.has(PERMISSIONS.ACADEMIC_MANAGE)) ownerId = u.id; // non-admins can only create personal reminders
    const [row] = await this.db
      .insert(calendarEvents)
      .values({ institutionId: u.institutionId, offeringId: b.offeringId, ownerId, title: b.title, description: b.description, type: ownerId ? 'PERSONAL' : b.type, startAt: b.startAt, endAt: b.endAt, allDay: b.allDay, createdById: u.id })
      .returning();
    if (!ownerId) await this.audit.log({ actorId: u.id, action: 'calendar_event.created', entityType: 'CalendarEvent', entityId: row.id, after: row });
    return row;
  }

  async deleteEvent(u: AuthUser, id: string) {
    const [e] = await this.db.select().from(calendarEvents).where(and(eq(calendarEvents.id, id), eq(calendarEvents.institutionId, u.institutionId)));
    if (!e) throw notFound('Event');
    const ok = e.createdById === u.id || (e.offeringId ? (await this.access.offering(u, e.offeringId)).canManage : u.permissions.has(PERMISSIONS.ACADEMIC_MANAGE));
    if (!ok) throw forbidden();
    await this.db.delete(calendarEvents).where(eq(calendarEvents.id, id));
    if (!e.ownerId) await this.audit.log({ actorId: u.id, action: 'calendar_event.deleted', entityType: 'CalendarEvent', entityId: id, before: e });
    return { ok: true };
  }

  // ───────── Lectures & webinars ─────────
  async sessions(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const rows = await this.db
      .select({ s: liveSessions, host: { firstName: users.firstName, lastName: users.lastName }, attendees: sql<number>`(select count(*)::int from ${sessionAttendance} sa where sa.session_id = ${liveSessions.id} and sa.attended)` })
      .from(liveSessions)
      .innerJoin(users, eq(users.id, liveSessions.hostId))
      .where(eq(liveSessions.offeringId, offeringId))
      .orderBy(desc(liveSessions.startAt));
    const mine = a.isLearner && rows.length ? await this.db.select().from(sessionAttendance).where(and(eq(sessionAttendance.userId, u.id), inArray(sessionAttendance.sessionId, rows.map((r) => r.s.id)))) : [];
    return rows.map((r) => ({
      ...r.s,
      hostName: fullName(r.host),
      attendeeCount: a.canManage || a.isOverseer ? r.attendees : undefined,
      attendanceTaken: r.attendees > 0,
      attended: a.isLearner ? (mine.find((m) => m.sessionId === r.s.id)?.attended ?? (r.attendees > 0 ? false : null)) : undefined,
    }));
  }

  async upcomingSessions(u: AuthUser) {
    const mine = await myOfferingIds(this.db, u.id);
    const ids = [...new Set([...mine.learning, ...mine.teaching])];
    if (!ids.length) return [];
    return this.db
      .select({ s: liveSessions, offeringTitle: offerings.title })
      .from(liveSessions)
      .innerJoin(offerings, eq(offerings.id, liveSessions.offeringId))
      .where(and(inArray(liveSessions.offeringId, ids), gte(liveSessions.endAt, new Date()), eq(liveSessions.status, 'SCHEDULED')))
      .orderBy(asc(liveSessions.startAt))
      .limit(20)
      .then((rows) => rows.map((r) => ({ ...r.s, offeringTitle: r.offeringTitle })));
  }

  async createSession(u: AuthUser, offeringId: string, b: z.infer<typeof webinarSchema>) {
    const a = await this.access.assertManage(u, offeringId);
    const [row] = await this.db.insert(liveSessions).values({ ...b, offeringId, hostId: u.id }).returning();
    await this.audit.log({ actorId: u.id, action: 'session.created', entityType: 'LiveSession', entityId: row.id, after: row });
    await this.notifications.notify({ userIds: await enrolledStudentIds(this.db, offeringId), type: 'session.scheduled', title: `${b.type === 'WEBINAR' ? 'Webinar' : 'Session'} scheduled: ${b.title}`, body: `${b.startAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST · ${a.offering.title}`, link: `/student/courses/${offeringId}/sessions` });
    return row;
  }

  private async sessionWithAccess(u: AuthUser, id: string) {
    const [s] = await this.db.select().from(liveSessions).where(eq(liveSessions.id, id));
    if (!s) throw notFound('Session');
    const a = await this.access.assertManage(u, s.offeringId);
    return { s, a };
  }

  async updateSession(u: AuthUser, id: string, b: z.infer<typeof webinarSchema>) {
    const { s, a } = await this.sessionWithAccess(u, id);
    const [row] = await this.db.update(liveSessions).set(b).where(eq(liveSessions.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: 'session.updated', entityType: 'LiveSession', entityId: id, before: s, after: row });
    if (+s.startAt !== +row.startAt)
      await this.notifications.notify({ userIds: await enrolledStudentIds(this.db, s.offeringId), type: 'session.rescheduled', title: `Rescheduled: ${row.title}`, body: `Now ${row.startAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST · ${a.offering.title}`, link: `/student/courses/${s.offeringId}/sessions` });
    return row;
  }

  async setSessionStatus(u: AuthUser, id: string, status: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED') {
    const { s, a } = await this.sessionWithAccess(u, id);
    const [row] = await this.db.update(liveSessions).set({ status }).where(eq(liveSessions.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: `session.${status.toLowerCase()}`, entityType: 'LiveSession', entityId: id });
    if (status === 'CANCELLED') await this.notifications.notify({ userIds: await enrolledStudentIds(this.db, s.offeringId), type: 'session.cancelled', title: `Cancelled: ${s.title}`, body: a.offering.title, link: `/student/courses/${s.offeringId}/sessions` });
    return row;
  }

  async attendance(u: AuthUser, id: string) {
    const { s } = await this.sessionWithAccess(u, id);
    const rows = await this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo, attended: sessionAttendance.attended })
      .from(enrollments)
      .innerJoin(users, eq(users.id, enrollments.userId))
      .leftJoin(sessionAttendance, and(eq(sessionAttendance.sessionId, id), eq(sessionAttendance.userId, users.id)))
      .where(and(eq(enrollments.offeringId, s.offeringId), eq(enrollments.status, 'ACTIVE')))
      .orderBy(sql`nullif(regexp_replace(${users.rollNo}, '\\D', '', 'g'), '')::int nulls last`);
    return rows.map((r) => ({ userId: r.id, name: fullName(r), rollNo: r.rollNo, attended: r.attended ?? false }));
  }

  async recordAttendance(u: AuthUser, id: string, attendedUserIds: string[]) {
    const { s } = await this.sessionWithAccess(u, id);
    const enrolled = new Set(await enrolledStudentIds(this.db, s.offeringId));
    if (attendedUserIds.some((x) => !enrolled.has(x))) throw badRequest('Attendance includes students who are not enrolled');
    await this.db.transaction(async (tx) => {
      await tx.delete(sessionAttendance).where(eq(sessionAttendance.sessionId, id));
      const rows = [...enrolled].map((uid) => ({ sessionId: id, userId: uid, attended: attendedUserIds.includes(uid) }));
      if (rows.length) await tx.insert(sessionAttendance).values(rows);
      await tx.update(liveSessions).set({ status: 'COMPLETED' }).where(eq(liveSessions.id, id));
      await this.audit.log({ actorId: u.id, action: 'session.attendance_recorded', entityType: 'LiveSession', entityId: id, after: { present: attendedUserIds.length, total: enrolled.size } }, tx);
    });
    return { present: attendedUserIds.length, total: enrolled.size };
  }
}
