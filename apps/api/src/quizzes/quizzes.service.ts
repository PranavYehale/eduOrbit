import { Inject, Injectable } from '@nestjs/common';
import { gradeQuestion, quizSchema } from '@eduorbit/shared';
import { and, asc, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { quizAnswers, quizAttempts, quizQuestions, quizzes, users } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, conflict, forbidden, fullName, notFound } from '../common/http';
import { enrolledStudentIds } from '../common/queries';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentsService } from '../assignments/assignments.service';

type QuizInput = z.infer<typeof quizSchema>;
const SAVE_GRACE_MS = 30_000; // network latency allowance for the final autosave

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

@Injectable()
export class QuizzesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private async load(id: string) {
    const [q] = await this.db.select().from(quizzes).where(eq(quizzes.id, id));
    if (!q) throw notFound('Quiz');
    return q;
  }
  private async questions(quizId: string) {
    return this.db.select().from(quizQuestions).where(eq(quizQuestions.quizId, quizId)).orderBy(asc(quizQuestions.position));
  }

  async listForOffering(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const staff = a.canManage || a.isOverseer;
    const rows = await this.db
      .select({
        q: quizzes,
        questionCount: sql<number>`(select count(*)::int from ${quizQuestions} qq where qq.quiz_id = ${quizzes.id})`,
        totalMarks: sql<number>`(select coalesce(sum(qq.marks),0)::float from ${quizQuestions} qq where qq.quiz_id = ${quizzes.id})`,
        attempts: sql<number>`(select count(*)::int from ${quizAttempts} qa where qa.quiz_id = ${quizzes.id} and qa.status <> 'IN_PROGRESS')`,
      })
      .from(quizzes)
      .where(and(eq(quizzes.offeringId, offeringId), staff ? sql`true` : inArray(quizzes.status, ['PUBLISHED', 'CLOSED'])))
      .orderBy(desc(quizzes.startAt));
    const mine = a.isLearner && rows.length ? await this.db.select().from(quizAttempts).where(and(eq(quizAttempts.studentId, u.id), inArray(quizAttempts.quizId, rows.map((r) => r.q.id)))) : [];
    return rows.map((r) => {
      const my = mine.filter((m) => m.quizId === r.q.id);
      const released = r.q.showResultsImmediately || !!r.q.resultsReleasedAt;
      return {
        id: r.q.id, title: r.q.title, status: r.q.status, startAt: r.q.startAt, endAt: r.q.endAt, durationMinutes: r.q.durationMinutes, maxAttempts: r.q.maxAttempts,
        questionCount: r.questionCount, totalMarks: r.totalMarks, resultsReleased: released,
        ...(staff ? { attemptCount: r.attempts } : {}),
        ...(a.isLearner
          ? { myAttempts: my.map((m) => ({ id: m.id, attemptNo: m.attemptNo, status: m.status, submittedAt: m.submittedAt, score: released ? m.score : null, maxScore: m.maxScore, deadlineAt: m.deadlineAt })) }
          : {}),
      };
    });
  }

  async create(u: AuthUser, offeringId: string, b: QuizInput) {
    const a = await this.access.assertManage(u, offeringId);
    if (b.assessmentComponentId && !a.offering.assessmentSchemeId) throw badRequest('This course has no assessment scheme');
    const { questions, ...fields } = b;
    return this.db.transaction(async (tx) => {
      const [q] = await tx.insert(quizzes).values({ ...fields, offeringId, createdById: u.id }).returning();
      await tx.insert(quizQuestions).values(questions.map((x, i) => ({ quizId: q.id, position: i + 1, type: x.type, prompt: x.prompt, options: x.options ?? null, pairs: x.pairs ?? null, correct: (x.correct ?? null) as unknown, marks: x.marks, negativeMarks: x.negativeMarks })));
      await this.audit.log({ actorId: u.id, action: 'quiz.created', entityType: 'Quiz', entityId: q.id, after: fields }, tx);
      return q;
    });
  }

  async update(u: AuthUser, id: string, b: QuizInput) {
    const q = await this.load(id);
    await this.access.assertManage(u, q.offeringId);
    const [{ n }] = await this.db.select({ n: count() }).from(quizAttempts).where(eq(quizAttempts.quizId, id));
    if (n) throw conflict('Students have already attempted this quiz; it can no longer be edited.');
    const { questions, ...fields } = b;
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(quizzes).set(fields).where(eq(quizzes.id, id)).returning();
      await tx.delete(quizQuestions).where(eq(quizQuestions.quizId, id));
      await tx.insert(quizQuestions).values(questions.map((x, i) => ({ quizId: id, position: i + 1, type: x.type, prompt: x.prompt, options: x.options ?? null, pairs: x.pairs ?? null, correct: (x.correct ?? null) as unknown, marks: x.marks, negativeMarks: x.negativeMarks })));
      await this.audit.log({ actorId: u.id, action: 'quiz.updated', entityType: 'Quiz', entityId: id, before: q, after: fields }, tx);
      return row;
    });
  }

  async setStatus(u: AuthUser, id: string, to: 'PUBLISHED' | 'CLOSED') {
    const q = await this.load(id);
    const a = await this.access.assertManage(u, q.offeringId);
    if (to === 'PUBLISHED' && q.status !== 'DRAFT') throw badRequest('Only draft quizzes can be published');
    if (to === 'CLOSED' && q.status !== 'PUBLISHED') throw badRequest('Only published quizzes can be closed');
    const [row] = await this.db.update(quizzes).set({ status: to }).where(eq(quizzes.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: `quiz.${to.toLowerCase()}`, entityType: 'Quiz', entityId: id });
    if (to === 'PUBLISHED')
      await this.notifications.notify({ userIds: await enrolledStudentIds(this.db, q.offeringId), type: 'quiz.published', title: `Quiz scheduled: ${q.title}`, body: `Opens ${q.startAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST · ${a.offering.title}`, link: `/student/quizzes/${id}` });
    return row;
  }

  async releaseResults(u: AuthUser, id: string) {
    const q = await this.load(id);
    const a = await this.access.assertManage(u, q.offeringId);
    await this.sweepExpired(id);
    const [row] = await this.db.update(quizzes).set({ resultsReleasedAt: new Date() }).where(eq(quizzes.id, id)).returning();
    const students = (await this.db.select({ id: quizAttempts.studentId }).from(quizAttempts).where(eq(quizAttempts.quizId, id))).map((r) => r.id);
    await this.audit.log({ actorId: u.id, action: 'quiz.results_released', entityType: 'Quiz', entityId: id });
    await this.notifications.notify({ userIds: students, type: 'quiz.results', title: `Quiz results released: ${q.title}`, body: a.offering.title, link: `/student/quizzes/${id}` });
    return row;
  }

  async get(u: AuthUser, id: string) {
    const q = await this.load(id);
    const a = await this.access.assertView(u, q.offeringId);
    const staff = a.canManage || a.isOverseer;
    if (!staff && q.status === 'DRAFT') throw notFound('Quiz');
    const qs = await this.questions(id);
    const totalMarks = qs.reduce((s, x) => s + x.marks, 0);
    if (staff) return { ...q, questions: a.canManage ? qs : qs.map((x) => AssignmentsService.publicQuestion(x as never)), totalMarks, access: { canManage: a.canManage } };
    await this.sweepExpired(id, u.id);
    const mine = await this.db.select().from(quizAttempts).where(and(eq(quizAttempts.quizId, id), eq(quizAttempts.studentId, u.id))).orderBy(asc(quizAttempts.attemptNo));
    const released = q.showResultsImmediately || !!q.resultsReleasedAt;
    const now = new Date();
    const inProgress = mine.find((m) => m.status === 'IN_PROGRESS');
    let canStart = false;
    let reason: string | null = null;
    if (!a.isLearner) reason = 'Only enrolled students can attempt this quiz';
    else if (q.status !== 'PUBLISHED') reason = 'This quiz is closed';
    else if (now < q.startAt) reason = 'This quiz has not opened yet';
    else if (now > q.endAt) reason = 'The quiz window has ended';
    else if (inProgress) reason = null;
    else if (mine.length >= q.maxAttempts) reason = 'You have used all attempts';
    else canStart = true;
    return {
      id: q.id, offeringId: q.offeringId, title: q.title, instructions: q.instructions, status: q.status, startAt: q.startAt, endAt: q.endAt, durationMinutes: q.durationMinutes,
      maxAttempts: q.maxAttempts, questionCount: qs.length, totalMarks, resultsReleased: released,
      attempts: mine.map((m) => ({ id: m.id, attemptNo: m.attemptNo, status: m.status, startedAt: m.startedAt, submittedAt: m.submittedAt, deadlineAt: m.deadlineAt, score: released ? m.score : null, maxScore: m.maxScore })),
      inProgressAttemptId: inProgress?.id ?? null,
      canStart,
      reason,
    };
  }

  async start(u: AuthUser, id: string) {
    const q = await this.load(id);
    const a = await this.access.offering(u, q.offeringId);
    if (!a.isLearner || a.enrollmentStatus !== 'ACTIVE') throw forbidden('Only enrolled students can attempt this quiz');
    const now = new Date();
    if (q.status !== 'PUBLISHED' || now < q.startAt || now > q.endAt) throw badRequest('This quiz is not open right now');
    await this.sweepExpired(id, u.id);
    const qs = await this.questions(id);
    return this.db.transaction(async (tx) => {
      // Serialise concurrent "start" clicks for the same student.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${id}:${u.id}`}))`);
      const mine = await tx.select().from(quizAttempts).where(and(eq(quizAttempts.quizId, id), eq(quizAttempts.studentId, u.id)));
      const open = mine.find((m) => m.status === 'IN_PROGRESS');
      if (open) return { attemptId: open.id, resumed: true };
      if (mine.length >= q.maxAttempts) throw badRequest('You have used all attempts');
      const order = {
        questionIds: q.shuffleQuestions ? shuffle(qs.map((x) => x.id)) : qs.map((x) => x.id),
        optionOrder: Object.fromEntries(qs.filter((x) => x.options?.length).map((x) => [x.id, q.shuffleOptions ? shuffle(x.options!.map((o) => o.id)) : x.options!.map((o) => o.id)])),
        rightOrder: Object.fromEntries(qs.filter((x) => x.type === 'MATCH').map((x) => [x.id, shuffle((x.pairs ?? []).map((p) => p.right))])),
      };
      const deadline = new Date(Math.min(now.getTime() + q.durationMinutes * 60_000, q.endAt.getTime()));
      const [att] = await tx
        .insert(quizAttempts)
        .values({ quizId: id, studentId: u.id, attemptNo: mine.length + 1, order, deadlineAt: deadline, maxScore: qs.reduce((s, x) => s + x.marks, 0) })
        .returning();
      await this.audit.log({ actorId: u.id, action: 'quiz.attempt_started', entityType: 'QuizAttempt', entityId: att.id }, tx);
      return { attemptId: att.id, resumed: false };
    });
  }

  private async ownAttempt(u: AuthUser, attemptId: string) {
    const [att] = await this.db.select().from(quizAttempts).where(eq(quizAttempts.id, attemptId));
    if (!att || att.studentId !== u.id) throw notFound('Attempt');
    return att;
  }

  async attempt(u: AuthUser, attemptId: string) {
    let att = await this.ownAttempt(u, attemptId);
    if (att.status === 'IN_PROGRESS' && att.deadlineAt.getTime() + SAVE_GRACE_MS < Date.now()) {
      await this.finish(att.id, 'AUTO_SUBMITTED');
      att = await this.ownAttempt(u, attemptId);
    }
    const q = await this.load(att.quizId);
    const qs = await this.questions(q.id);
    const answers = await this.db.select().from(quizAnswers).where(eq(quizAnswers.attemptId, att.id));
    const released = q.showResultsImmediately || !!q.resultsReleasedAt;
    const showKey = att.status !== 'IN_PROGRESS' && released;
    const byId = new Map(qs.map((x) => [x.id, x]));
    return {
      id: att.id, quizId: q.id, title: q.title, instructions: q.instructions, status: att.status, startedAt: att.startedAt, deadlineAt: att.deadlineAt,
      serverNow: new Date(), remainingSeconds: Math.max(0, Math.floor((att.deadlineAt.getTime() - Date.now()) / 1000)),
      score: showKey ? att.score : null, maxScore: att.maxScore, resultsReleased: released,
      questions: att.order.questionIds.map((qid, i) => {
        const x = byId.get(qid)!;
        const ans = answers.find((a) => a.questionId === qid);
        const optOrder = att.order.optionOrder[qid];
        return {
          id: x.id, number: i + 1, type: x.type, prompt: x.prompt, marks: x.marks, negativeMarks: x.negativeMarks,
          options: x.options && optOrder ? optOrder.map((oid) => x.options!.find((o) => o.id === oid)!) : x.options,
          matchLeft: x.type === 'MATCH' ? (x.pairs ?? []).map((p) => p.left) : undefined,
          matchRight: x.type === 'MATCH' ? att.order.rightOrder[qid] : undefined,
          answer: ans?.answer ?? null,
          flagged: ans?.flagged ?? false,
          ...(showKey ? { isCorrect: ans?.isCorrect ?? null, awarded: ans?.awarded ?? null, correct: x.type === 'MATCH' ? (x.pairs ?? []).map((p) => p.right) : x.correct } : {}),
        };
      }),
    };
  }

  async saveAnswer(u: AuthUser, attemptId: string, b: { questionId: string; answer?: unknown; flagged?: boolean }) {
    const att = await this.ownAttempt(u, attemptId);
    if (att.status !== 'IN_PROGRESS') throw conflict('This attempt has already been submitted');
    if (Date.now() > att.deadlineAt.getTime() + SAVE_GRACE_MS) {
      await this.finish(att.id, 'AUTO_SUBMITTED');
      throw conflict('Time is up. Your attempt was submitted automatically.');
    }
    if (!att.order.questionIds.includes(b.questionId)) throw badRequest('Unknown question');
    if (JSON.stringify(b.answer ?? null).length > 20000) throw badRequest('Answer is too long');
    await this.db
      .insert(quizAnswers)
      .values({ attemptId, questionId: b.questionId, answer: (b.answer ?? null) as unknown, flagged: b.flagged ?? false })
      .onConflictDoUpdate({ target: [quizAnswers.attemptId, quizAnswers.questionId], set: { answer: (b.answer ?? null) as unknown, flagged: b.flagged ?? false, savedAt: new Date() } });
    return { ok: true, savedAt: new Date() };
  }

  async focusLoss(u: AuthUser, attemptId: string) {
    const att = await this.ownAttempt(u, attemptId);
    if (att.status === 'IN_PROGRESS') await this.db.update(quizAttempts).set({ focusLossCount: sql`${quizAttempts.focusLossCount} + 1` }).where(eq(quizAttempts.id, attemptId));
    return { ok: true };
  }

  async submit(u: AuthUser, attemptId: string) {
    const att = await this.ownAttempt(u, attemptId);
    if (att.status !== 'IN_PROGRESS') throw conflict('Already submitted');
    await this.finish(att.id, Date.now() > att.deadlineAt.getTime() + SAVE_GRACE_MS ? 'AUTO_SUBMITTED' : 'SUBMITTED');
    return this.attempt(u, attemptId);
  }

  /** Grades and closes an attempt. Idempotent (guarded by status in the UPDATE). */
  async finish(attemptId: string, status: 'SUBMITTED' | 'AUTO_SUBMITTED') {
    await this.db.transaction(async (tx) => {
      const [att] = await tx.select().from(quizAttempts).where(eq(quizAttempts.id, attemptId)).for('update');
      if (!att || att.status !== 'IN_PROGRESS') return;
      const qs = await tx.select().from(quizQuestions).where(eq(quizQuestions.quizId, att.quizId));
      const answers = await tx.select().from(quizAnswers).where(eq(quizAnswers.attemptId, attemptId));
      let score = 0;
      for (const q of qs) {
        const ans = answers.find((a) => a.questionId === q.id);
        const g = gradeQuestion({ id: q.id, type: q.type, marks: q.marks, negativeMarks: q.negativeMarks, correct: q.correct, pairs: q.pairs }, ans?.answer);
        if (g.awarded != null) score += g.awarded;
        if (ans) await tx.update(quizAnswers).set({ isCorrect: g.correct, awarded: g.awarded }).where(eq(quizAnswers.id, ans.id));
        else await tx.insert(quizAnswers).values({ attemptId, questionId: q.id, answer: null, isCorrect: g.correct === null ? null : false, awarded: g.awarded === null ? null : 0 });
      }
      await tx.update(quizAttempts).set({ status, submittedAt: new Date(), score: Math.max(0, Math.round(score * 100) / 100) }).where(eq(quizAttempts.id, attemptId));
      await this.audit.log({ actorId: att.studentId, action: `quiz.attempt_${status.toLowerCase()}`, entityType: 'QuizAttempt', entityId: attemptId }, tx);
    });
  }

  /** Auto-submits attempts whose time has run out (called lazily and by the worker). */
  async sweepExpired(quizId?: string, studentId?: string) {
    const cutoff = new Date(Date.now() - SAVE_GRACE_MS);
    const conds = [eq(quizAttempts.status, 'IN_PROGRESS' as const), lt(quizAttempts.deadlineAt, cutoff)];
    if (quizId) conds.push(eq(quizAttempts.quizId, quizId));
    if (studentId) conds.push(eq(quizAttempts.studentId, studentId));
    const expired = await this.db.select({ id: quizAttempts.id }).from(quizAttempts).where(and(...conds)).limit(500);
    for (const e of expired) await this.finish(e.id, 'AUTO_SUBMITTED');
    return expired.length;
  }

  async results(u: AuthUser, quizId: string) {
    const q = await this.load(quizId);
    const a = await this.access.offering(u, q.offeringId);
    if (!a.canManage && !a.isOverseer) throw a.canView ? forbidden() : notFound('Quiz');
    await this.sweepExpired(quizId);
    const rows = await this.db
      .select({ att: quizAttempts, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo })
      .from(quizAttempts)
      .innerJoin(users, eq(users.id, quizAttempts.studentId))
      .where(eq(quizAttempts.quizId, quizId))
      .orderBy(asc(users.rollNo), asc(quizAttempts.attemptNo));
    return rows.map((r) => ({
      attemptId: r.att.id, student: { name: fullName(r), rollNo: r.rollNo }, attemptNo: r.att.attemptNo, status: r.att.status, startedAt: r.att.startedAt,
      submittedAt: r.att.submittedAt, score: r.att.score, maxScore: r.att.maxScore,
      /** Informational only — tab switches are not proof of malpractice. */
      focusLossCount: r.att.focusLossCount,
    }));
  }

  async myQuizzes(u: AuthUser) {
    const rows = await this.db.execute<{ id: string; title: string; offering_id: string; offering_title: string; start_at: Date; end_at: Date; status: string; attempts: number }>(sql`
      select q.id, q.title, q.offering_id, o.title as offering_title, q.start_at, q.end_at, q.status,
        (select count(*)::int from quiz_attempts qa where qa.quiz_id = q.id and qa.student_id = ${u.id}) as attempts
      from quizzes q
      join course_offerings o on o.id = q.offering_id
      join enrollments e on e.offering_id = q.offering_id and e.user_id = ${u.id} and e.status = 'ACTIVE'
      where q.status in ('PUBLISHED','CLOSED')
      order by q.start_at desc limit 200`);
    return rows.rows.map((r) => ({ id: r.id, title: r.title, offeringId: r.offering_id, offeringTitle: r.offering_title, startAt: r.start_at, endAt: r.end_at, status: r.status, attempts: r.attempts }));
  }
}
