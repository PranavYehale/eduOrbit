import { Inject, Injectable } from '@nestjs/common';
import { reviewSchema, threadSchema } from '@eduorbit/shared';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { z } from 'zod';
import { config } from '../config';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { assignments, certificates, courseReviews, courses, discussionPosts, discussionThreads, evaluations, institutions, offerings, submissions, users, semesters, academicYears } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { friendlyCode } from '../common/crypto';
import { badRequest, conflict, forbidden, fullName, likeTerm, notFound } from '../common/http';
import { staffIds } from '../common/queries';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgressService } from '../progress/progress.service';
import { myOfferingIds } from './communication.service';

const EDIT_WINDOW_MS = 15 * 60_000;
const MIN_REVIEWS_FOR_AGGREGATE = 3;

@Injectable()
export class CommunityService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly progress: ProgressService,
  ) {}

  // ───────── Discussions ─────────
  async threads(u: AuthUser, q: { offeringId?: string; q?: string }) {
    let ids: string[];
    let canModerate = false;
    if (q.offeringId) {
      const a = await this.access.assertView(u, q.offeringId);
      ids = [q.offeringId];
      canModerate = a.canManage;
    } else {
      const mine = await myOfferingIds(this.db, u.id);
      ids = [...new Set([...mine.learning, ...mine.teaching])];
    }
    if (!ids.length) return [];
    const conds = [inArray(discussionThreads.offeringId, ids)];
    if (!canModerate) conds.push(or(isNull(discussionThreads.hiddenAt), eq(discussionThreads.authorId, u.id))!);
    if (q.q) conds.push(or(ilike(discussionThreads.title, likeTerm(q.q)), ilike(discussionThreads.body, likeTerm(q.q)))!);
    const rows = await this.db
      .select({
        t: discussionThreads,
        author: { firstName: users.firstName, lastName: users.lastName },
        offeringTitle: offerings.title,
        replies: sql<number>`(select count(*)::int from ${discussionPosts} p where p.thread_id = ${discussionThreads.id} and p.hidden_at is null)`,
      })
      .from(discussionThreads)
      .innerJoin(users, eq(users.id, discussionThreads.authorId))
      .innerJoin(offerings, eq(offerings.id, discussionThreads.offeringId))
      .where(and(...conds))
      .orderBy(desc(discussionThreads.isPinned), desc(discussionThreads.lastActivityAt))
      .limit(200);
    return rows.map((r) => ({ ...r.t, authorName: fullName(r.author), offeringTitle: r.offeringTitle, replies: r.replies, answered: !!r.t.acceptedPostId }));
  }

  async createThread(u: AuthUser, b: z.infer<typeof threadSchema>) {
    const a = await this.access.assertView(u, b.offeringId);
    const [{ n }] = await this.db.select({ n: count() }).from(discussionThreads).where(and(eq(discussionThreads.authorId, u.id), sql`${discussionThreads.createdAt} > now() - interval '10 minutes'`));
    if (n >= 5) throw badRequest('You are posting too quickly. Please wait a few minutes.');
    const [row] = await this.db.insert(discussionThreads).values({ offeringId: b.offeringId, authorId: u.id, title: b.title, body: b.body }).returning();
    await this.notifications.notify({ userIds: (await staffIds(this.db, b.offeringId)).filter((x) => x !== u.id), type: 'discussion.thread', title: `New question in ${a.offering.title}`, body: b.title, link: `/discussions/${row.id}` });
    return row;
  }

  private async threadWithAccess(u: AuthUser, id: string) {
    const [t] = await this.db.select().from(discussionThreads).where(eq(discussionThreads.id, id));
    if (!t) throw notFound('Thread');
    const a = await this.access.assertView(u, t.offeringId);
    if (t.hiddenAt && !a.canManage && t.authorId !== u.id) throw notFound('Thread');
    return { t, a };
  }

  async thread(u: AuthUser, id: string) {
    const { t, a } = await this.threadWithAccess(u, id);
    const [author] = await this.db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, t.authorId));
    const posts = await this.db
      .select({ p: discussionPosts, author: { id: users.id, firstName: users.firstName, lastName: users.lastName } })
      .from(discussionPosts)
      .innerJoin(users, eq(users.id, discussionPosts.authorId))
      .where(eq(discussionPosts.threadId, id))
      .orderBy(asc(discussionPosts.createdAt));
    const staff = new Set(await staffIds(this.db, t.offeringId, ['OWNER', 'INSTRUCTOR', 'EVALUATOR']));
    const [o] = await this.db.select({ title: offerings.title }).from(offerings).where(eq(offerings.id, t.offeringId));
    return {
      ...t,
      offeringTitle: o.title,
      authorName: fullName(author),
      authorIsStaff: staff.has(t.authorId),
      canModerate: a.canManage,
      canEdit: t.authorId === u.id && Date.now() - +t.createdAt < EDIT_WINDOW_MS,
      posts: posts
        .filter((p) => !p.p.hiddenAt || a.canManage || p.p.authorId === u.id)
        .map((p) => ({
          id: p.p.id,
          body: p.p.hiddenAt && !a.canManage ? '[removed by moderator]' : p.p.body,
          hidden: !!p.p.hiddenAt,
          createdAt: p.p.createdAt,
          authorName: fullName(p.author),
          authorIsStaff: staff.has(p.author.id),
          isMine: p.author.id === u.id,
          accepted: t.acceptedPostId === p.p.id,
          reportCount: a.canManage ? p.p.reportCount : undefined,
        })),
    };
  }

  async reply(u: AuthUser, threadId: string, body: string) {
    const { t, a } = await this.threadWithAccess(u, threadId);
    if (t.isLocked && !a.canManage) throw forbidden('This thread is locked');
    const [row] = await this.db.insert(discussionPosts).values({ threadId, authorId: u.id, body }).returning();
    await this.db.update(discussionThreads).set({ lastActivityAt: new Date() }).where(eq(discussionThreads.id, threadId));
    if (t.authorId !== u.id) await this.notifications.notify({ userIds: [t.authorId], type: 'discussion.reply', title: `New reply: ${t.title}`, link: `/discussions/${threadId}` });
    return row;
  }

  async moderateThread(u: AuthUser, id: string, action: 'pin' | 'unpin' | 'lock' | 'unlock' | 'hide' | 'unhide') {
    const { t, a } = await this.threadWithAccess(u, id);
    if (!a.canManage) throw forbidden('Only course staff can moderate discussions');
    const patch = { pin: { isPinned: true }, unpin: { isPinned: false }, lock: { isLocked: true }, unlock: { isLocked: false }, hide: { hiddenAt: new Date() }, unhide: { hiddenAt: null } }[action];
    const [row] = await this.db.update(discussionThreads).set(patch).where(eq(discussionThreads.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: `discussion.thread_${action}`, entityType: 'DiscussionThread', entityId: id, before: t });
    return row;
  }

  async accept(u: AuthUser, threadId: string, postId: string | null) {
    const { a } = await this.threadWithAccess(u, threadId);
    if (!a.canManage) throw forbidden('Only course staff can mark an accepted answer');
    if (postId) {
      const [p] = await this.db.select().from(discussionPosts).where(and(eq(discussionPosts.id, postId), eq(discussionPosts.threadId, threadId)));
      if (!p) throw notFound('Reply');
    }
    await this.db.update(discussionThreads).set({ acceptedPostId: postId }).where(eq(discussionThreads.id, threadId));
    return { ok: true };
  }

  async moderatePost(u: AuthUser, postId: string, action: 'hide' | 'unhide' | 'report' | 'delete') {
    const [p] = await this.db.select().from(discussionPosts).where(eq(discussionPosts.id, postId));
    if (!p) throw notFound('Reply');
    const { a, t } = await this.threadWithAccess(u, p.threadId);
    if (action === 'report') {
      await this.db.update(discussionPosts).set({ reportCount: sql`${discussionPosts.reportCount} + 1` }).where(eq(discussionPosts.id, postId));
      await this.notifications.notify({ userIds: await staffIds(this.db, t.offeringId), type: 'discussion.reported', title: `A reply was reported in “${t.title}”`, link: `/discussions/${t.id}` });
      return { ok: true };
    }
    if (action === 'delete') {
      if (p.authorId !== u.id || Date.now() - +p.createdAt > EDIT_WINDOW_MS) throw forbidden('You can only delete your own reply within 15 minutes');
      await this.db.update(discussionPosts).set({ hiddenAt: new Date() }).where(eq(discussionPosts.id, postId));
      return { ok: true };
    }
    if (!a.canManage) throw forbidden('Only course staff can moderate discussions');
    await this.db.update(discussionPosts).set({ hiddenAt: action === 'hide' ? new Date() : null }).where(eq(discussionPosts.id, postId));
    await this.audit.log({ actorId: u.id, action: `discussion.post_${action}`, entityType: 'DiscussionPost', entityId: postId, before: p });
    return { ok: true };
  }

  async reportThread(u: AuthUser, id: string) {
    const { t } = await this.threadWithAccess(u, id);
    await this.db.update(discussionThreads).set({ reportCount: sql`${discussionThreads.reportCount} + 1` }).where(eq(discussionThreads.id, id));
    await this.notifications.notify({ userIds: await staffIds(this.db, t.offeringId), type: 'discussion.reported', title: `A thread was reported: “${t.title}”`, link: `/discussions/${id}` });
    return { ok: true };
  }

  // ───────── Reviews ─────────
  async reviews(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const rows = await this.db
      .select({ r: courseReviews, author: { firstName: users.firstName, lastName: users.lastName } })
      .from(courseReviews)
      .innerJoin(users, eq(users.id, courseReviews.userId))
      .where(and(eq(courseReviews.offeringId, offeringId), a.canManage ? sql`true` : or(eq(courseReviews.status, 'VISIBLE'), eq(courseReviews.userId, u.id))!))
      .orderBy(desc(courseReviews.createdAt));
    const visible = rows.filter((r) => r.r.status === 'VISIBLE');
    const mine = rows.find((r) => r.r.userId === u.id)?.r ?? null;
    return {
      aggregate: visible.length >= MIN_REVIEWS_FOR_AGGREGATE ? { average: Math.round((visible.reduce((s, r) => s + r.r.rating, 0) / visible.length) * 10) / 10, count: visible.length } : { average: null, count: visible.length, note: `Average shown after ${MIN_REVIEWS_FOR_AGGREGATE} reviews` },
      // Student reviewers are shown by first name + initial only.
      reviews: rows.map((r) => ({ id: r.r.id, rating: r.r.rating, title: r.r.title, body: r.r.body, status: r.r.status, createdAt: r.r.createdAt, updatedAt: r.r.updatedAt, author: `${r.author.firstName} ${r.author.lastName.charAt(0)}.`, isMine: r.r.userId === u.id })),
      mine,
      canReview: a.isLearner,
      canModerate: a.canManage,
    };
  }

  async upsertReview(u: AuthUser, offeringId: string, b: z.infer<typeof reviewSchema>) {
    const a = await this.access.assertView(u, offeringId);
    if (!a.isLearner) throw forbidden('Only enrolled students can review this course');
    const [row] = await this.db
      .insert(courseReviews)
      .values({ offeringId, userId: u.id, rating: b.rating, title: b.title, body: b.body })
      .onConflictDoUpdate({ target: [courseReviews.offeringId, courseReviews.userId], set: { rating: b.rating, title: b.title, body: b.body, updatedAt: new Date() } })
      .returning();
    return row;
  }

  async moderateReview(u: AuthUser, id: string, status: 'VISIBLE' | 'HIDDEN') {
    const [r] = await this.db.select().from(courseReviews).where(eq(courseReviews.id, id));
    if (!r) throw notFound('Review');
    await this.access.assertManage(u, r.offeringId);
    await this.db.update(courseReviews).set({ status }).where(eq(courseReviews.id, id));
    await this.audit.log({ actorId: u.id, action: `review.${status.toLowerCase()}`, entityType: 'CourseReview', entityId: id, before: r });
    return { ok: true };
  }

  // ───────── Certificates ─────────
  /** Marks % across REQUIRED published assignments, using only published results. */
  private async marksPercent(studentId: string, offeringId: string) {
    const rows = await this.db
      .select({ max: assignments.maxMarks, final: sql<number | null>`(select e.final_marks::float from ${evaluations} e where e.submission_id = ${submissions.id} and e.status = 'PUBLISHED' order by e.published_at desc limit 1)` })
      .from(assignments)
      .leftJoin(submissions, and(eq(submissions.assignmentId, assignments.id), eq(submissions.studentId, studentId)))
      .where(and(eq(assignments.offeringId, offeringId), eq(assignments.isRequired, true), inArray(assignments.status, ['PUBLISHED', 'CLOSED'])));
    const maxSum = rows.reduce((s, r) => s + r.max, 0);
    if (!maxSum) return null;
    return Math.round((rows.reduce((s, r) => s + (r.final ?? 0), 0) / maxSum) * 10000) / 100;
  }

  async certificateStatus(u: AuthUser, offeringId: string, studentId = u.id) {
    const a = await this.access.assertView(u, offeringId);
    if (studentId !== u.id && !a.canManage) throw forbidden();
    const o = a.offering;
    const progress = await this.progress.one(studentId, offeringId);
    const marksPercent = o.certificateMinPercent != null ? await this.marksPercent(studentId, offeringId) : null;
    const reasons: string[] = [];
    if (!o.certificateEnabled) reasons.push('Certificates are not offered for this course.');
    if (progress.percent == null) reasons.push('This course has no required activities yet.');
    else if (progress.percent < o.certificateMinCompletion) reasons.push(`Complete at least ${o.certificateMinCompletion}% of required activities (currently ${progress.percent}%).`);
    if (o.certificateMinPercent != null && (marksPercent ?? 0) < o.certificateMinPercent) reasons.push(`Score at least ${o.certificateMinPercent}% in assessed work (currently ${marksPercent ?? 0}%, published marks only).`);
    const [cert] = await this.db.select().from(certificates).where(and(eq(certificates.offeringId, offeringId), eq(certificates.userId, studentId)));
    return {
      enabled: o.certificateEnabled,
      threshold: o.certificateMinCompletion,
      minMarksPercent: o.certificateMinPercent,
      progress,
      marksPercent,
      eligible: reasons.length === 0,
      reasons,
      certificate: cert ? { id: cert.id, serial: cert.serial, issuedAt: cert.issuedAt, revokedAt: cert.revokedAt, revokeReason: cert.revokeReason } : null,
    };
  }

  async issueCertificate(u: AuthUser, offeringId: string) {
    const st = await this.certificateStatus(u, offeringId);
    if (st.certificate && !st.certificate.revokedAt) return st.certificate;
    if (st.certificate?.revokedAt) throw conflict('Your certificate was revoked. Contact the course owner.');
    if (!st.eligible) throw badRequest(st.reasons.join(' '));
    const [row] = await this.db
      .insert(certificates)
      .values({ offeringId, userId: u.id, serial: `EO-${new Date().getFullYear()}-${friendlyCode(8)}`, completionPercent: st.progress.percent ?? 0, marksPercent: st.marksPercent })
      .onConflictDoNothing()
      .returning();
    const cert = row ?? (await this.db.select().from(certificates).where(and(eq(certificates.offeringId, offeringId), eq(certificates.userId, u.id))))[0];
    await this.audit.log({ actorId: u.id, action: 'certificate.issued', entityType: 'Certificate', entityId: cert.id, after: { serial: cert.serial } });
    return cert;
  }

  async revokeCertificate(u: AuthUser, id: string, reason: string, reissue = false) {
    const [c] = await this.db.select().from(certificates).where(eq(certificates.id, id));
    if (!c) throw notFound('Certificate');
    await this.access.assertAdminister(u, c.offeringId);
    if (reissue) {
      await this.db.delete(certificates).where(eq(certificates.id, id));
      await this.audit.log({ actorId: u.id, action: 'certificate.reset_for_reissue', entityType: 'Certificate', entityId: id, before: c, after: { reason } });
      return { ok: true };
    }
    await this.db.update(certificates).set({ revokedAt: new Date(), revokeReason: reason }).where(eq(certificates.id, id));
    await this.audit.log({ actorId: u.id, action: 'certificate.revoked', entityType: 'Certificate', entityId: id, before: c, after: { reason } });
    return { ok: true };
  }

  async myCertificates(u: AuthUser) {
    return this.db
      .select({ c: certificates, offeringTitle: offerings.title, courseCode: courses.code })
      .from(certificates)
      .innerJoin(offerings, eq(offerings.id, certificates.offeringId))
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .where(eq(certificates.userId, u.id))
      .orderBy(desc(certificates.issuedAt))
      .then((r) => r.map((x) => ({ ...x.c, offeringTitle: x.offeringTitle, courseCode: x.courseCode })));
  }

  private async certificateData(serial: string) {
    const [row] = await this.db
      .select({ c: certificates, first: users.firstName, last: users.lastName, offeringTitle: offerings.title, courseCode: courses.code, courseTitle: courses.title, inst: institutions.name, semester: semesters.name, year: academicYears.label })
      .from(certificates)
      .innerJoin(users, eq(users.id, certificates.userId))
      .innerJoin(offerings, eq(offerings.id, certificates.offeringId))
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .innerJoin(institutions, eq(institutions.id, courses.institutionId))
      .innerJoin(semesters, eq(semesters.id, offerings.semesterId))
      .innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId))
      .where(eq(certificates.serial, serial));
    return row ?? null;
  }

  /** Public verification: reveals only what is printed on the certificate itself. */
  async verify(serial: string) {
    const r = await this.certificateData(serial);
    if (!r) return { valid: false, serial };
    return {
      valid: !r.c.revokedAt,
      revoked: !!r.c.revokedAt,
      serial,
      holder: `${r.first} ${r.last}`,
      course: `${r.courseCode} — ${r.courseTitle}`,
      offering: r.offeringTitle,
      institution: r.inst,
      term: `${r.semester}, ${r.year}`,
      issuedAt: r.c.issuedAt,
    };
  }

  async certificatePdf(u: AuthUser, id: string): Promise<{ filename: string; buffer: Buffer }> {
    const [c] = await this.db.select().from(certificates).where(eq(certificates.id, id));
    if (!c) throw notFound('Certificate');
    if (c.userId !== u.id) {
      const a = await this.access.offering(u, c.offeringId);
      if (!a.canManage && !a.isOverseer) throw notFound('Certificate');
    }
    if (c.revokedAt) throw conflict('This certificate has been revoked');
    const r = (await this.certificateData(c.serial))!;
    const verifyUrl = `${config.appUrl}/verify/${encodeURIComponent(c.serial)}`;
    const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 220, color: { dark: '#1E1B4B' } });
    const buffer = await new Promise<Buffer>((resolve) => {
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `Certificate ${c.serial}`, Author: config.brandName } });
      const chunks: Buffer[] = [];
      doc.on('data', (d) => chunks.push(d));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      const W = doc.page.width;
      const H = doc.page.height;
      doc.rect(0, 0, W, H).fill('#FFFFFF');
      doc.rect(24, 24, W - 48, H - 48).lineWidth(3).stroke('#3730A3');
      doc.rect(34, 34, W - 68, H - 68).lineWidth(1).stroke('#F59E0B');
      doc.circle(W / 2, 92, 26).lineWidth(3).stroke('#7C3AED');
      doc.circle(W / 2, 92, 9).fill('#F59E0B');
      doc.fillColor('#3730A3').font('Helvetica-Bold').fontSize(14).text(config.brandName.toUpperCase(), 0, 128, { align: 'center', characterSpacing: 4 });
      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(34).text('Certificate of Completion', 0, 160, { align: 'center' });
      doc.font('Helvetica').fontSize(14).fillColor('#4B5563').text('This is to certify that', 0, 222, { align: 'center' });
      doc.font('Helvetica-Bold').fontSize(30).fillColor('#1E1B4B').text(`${r.first} ${r.last}`, 0, 248, { align: 'center' });
      doc.font('Helvetica').fontSize(14).fillColor('#4B5563').text('has successfully completed the course', 0, 296, { align: 'center' });
      doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827').text(`${r.courseCode} — ${r.courseTitle}`, 80, 322, { align: 'center', width: W - 160 });
      doc.font('Helvetica').fontSize(12).fillColor('#4B5563').text(`${r.offeringTitle} · ${r.semester}, ${r.year} · ${r.inst}`, 80, 356, { align: 'center', width: W - 160 });
      doc.fontSize(11).text(`Activity completion: ${c.completionPercent}%${c.marksPercent != null ? ` · Assessed score: ${c.marksPercent}%` : ''}`, 0, 380, { align: 'center' });
      doc.image(qr, W - 190, H - 200, { width: 120 });
      doc.fontSize(9).fillColor('#6B7280').text('Scan to verify', W - 190, H - 76, { width: 120, align: 'center' });
      doc.fontSize(11).fillColor('#111827').text(`Certificate ID: ${c.serial}`, 70, H - 120);
      doc.text(`Issued: ${c.issuedAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })}`, 70, H - 102);
      doc.fontSize(9).fillColor('#6B7280').text(`Verify at ${verifyUrl}`, 70, H - 84);
      doc.end();
    });
    return { filename: `certificate-${c.serial}.pdf`, buffer };
  }
}
