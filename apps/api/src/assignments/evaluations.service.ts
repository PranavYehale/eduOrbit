import { Inject, Injectable } from '@nestjs/common';
import { applyLatePenalty, evaluationSchema, PERMISSIONS } from '@eduorbit/shared';
import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql, SQL } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db, Tx } from '../db/client';
import {
  assignments,
  courseStaff,
  courses,
  enrollments,
  evaluationCriteria,
  evaluations,
  gradeHistory,
  offerings,
  semesters,
  submissionAttempts,
  submissions,
  users,
} from '../db/schema';
import { AccessService, OfferingAccess } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, conflict, forbidden, fullName, likeTerm, notFound } from '../common/http';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentsService } from './assignments.service';
import { SubmissionsService } from './submissions.service';

type EvalInput = z.infer<typeof evaluationSchema>;
type EvalRow = typeof evaluations.$inferSelect;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Evaluation state machine:
 *   DRAFT ──submit──▶ SUBMITTED ──(moderation required?)──▶ APPROVED | REJECTED(→ edit → DRAFT)
 *   SUBMITTED (no moderation) / APPROVED ──publish──▶ PUBLISHED
 *   PUBLISHED / SUBMITTED / APPROVED ──reopen(reason)──▶ DRAFT
 * Every transition writes a GradeHistory row and an audit log entry in the same transaction.
 */
@Injectable()
export class EvaluationsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly assignments: AssignmentsService,
    private readonly submissionsSvc: SubmissionsService,
  ) {}

  // ───────── Authorization helpers ─────────
  private async ctx(u: AuthUser, submissionId: string) {
    const [row] = await this.db.select({ sub: submissions, asg: assignments }).from(submissions).innerJoin(assignments, eq(assignments.id, submissions.assignmentId)).where(eq(submissions.id, submissionId));
    if (!row) throw notFound('Submission');
    const acc = await this.access.offering(u, row.asg.offeringId);
    const assignedToMe = row.sub.evaluatorId === u.id && acc.isEvaluator;
    const canEvaluate = acc.canEvaluateAll || assignedToMe;
    const canModerate = acc.canAdminister || (u.permissions.has(PERMISSIONS.MARKS_APPROVE) && acc.isOverseer);
    const canRead = canEvaluate || canModerate || acc.isOverseer;
    return { sub: row.sub, asg: row.asg, acc, canEvaluate, canModerate, canRead, isStudentOwner: row.sub.studentId === u.id };
  }

  private async assertMarksUnlocked(acc: OfferingAccess) {
    const [s] = await this.db.select({ locked: semesters.marksLockedAt }).from(semesters).where(eq(semesters.id, acc.offering.semesterId));
    if (s?.locked) throw conflict('Marks for this semester are locked. Ask an administrator to unlock them.');
  }

  private async latestFinalAttempt(submissionId: string) {
    const [t] = await this.db
      .select()
      .from(submissionAttempts)
      .where(and(eq(submissionAttempts.submissionId, submissionId), eq(submissionAttempts.isFinal, true)))
      .orderBy(desc(submissionAttempts.attemptNo))
      .limit(1);
    return t ?? null;
  }

  private async currentEvaluation(attemptId: string) {
    const [e] = await this.db.select().from(evaluations).where(eq(evaluations.attemptId, attemptId));
    return e ?? null;
  }

  private async history(tx: Tx, e: { id: string }, by: string, action: string, from: Partial<EvalRow> | null, to: Partial<EvalRow>, reason?: string | null) {
    await tx.insert(gradeHistory).values({
      evaluationId: e.id,
      changedById: by,
      action,
      fromMarks: from?.finalMarks ?? null,
      toMarks: to.finalMarks ?? null,
      fromStatus: from?.status ?? null,
      toStatus: to.status ?? null,
      reason: reason ?? null,
    });
  }

  // ───────── Staff roster of submissions ─────────
  async listForAssignment(u: AuthUser, assignmentId: string, q: { status?: string; q?: string; sort?: string; order: 'asc' | 'desc' }) {
    const asg = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, asg.offeringId);
    if (!acc.canEvaluateAll && !acc.isEvaluator && !acc.isOverseer) throw acc.canView ? forbidden() : notFound('Assignment');
    const onlyAssigned = !acc.canEvaluateAll && !acc.isOverseer;
    const conds: SQL[] = [eq(enrollments.offeringId, asg.offeringId), inArray(enrollments.status, ['ACTIVE', 'COMPLETED'])];
    if (onlyAssigned) conds.push(eq(submissions.evaluatorId, u.id));
    if (q.q) conds.push(or(ilike(users.firstName, likeTerm(q.q)), ilike(users.lastName, likeTerm(q.q)), ilike(users.rollNo, likeTerm(q.q)), ilike(users.registrationNo, likeTerm(q.q)))!);
    const latest = sql`(select max(t.attempt_no) from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.is_final)`;
    const rows = await this.db
      .select({
        student: { id: users.id, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo, registrationNo: users.registrationNo },
        sub: submissions,
        evaluatorFirst: sql<string | null>`(select u2.first_name || ' ' || u2.last_name from ${users} u2 where u2.id = ${submissions.evaluatorId})`,
        submittedAt: sql<Date | null>`(select t.submitted_at from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.attempt_no = ${latest})`,
        isLate: sql<boolean | null>`(select t.is_late from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.attempt_no = ${latest})`,
        evalStatus: sql<string | null>`(select e.status from ${evaluations} e join ${submissionAttempts} t on t.id = e.attempt_id where e.submission_id = ${submissions.id} and t.attempt_no = ${latest})`,
        finalMarks: sql<string | null>`(select e.final_marks from ${evaluations} e join ${submissionAttempts} t on t.id = e.attempt_id where e.submission_id = ${submissions.id} and t.attempt_no = ${latest})`,
        autoScore: sql<string | null>`(select t.auto_score from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.attempt_no = ${latest})`,
      })
      .from(enrollments)
      .innerJoin(users, eq(users.id, enrollments.userId))
      .leftJoin(submissions, and(eq(submissions.assignmentId, assignmentId), eq(submissions.studentId, users.id)))
      .where(and(...conds))
      .orderBy(sql`nullif(regexp_replace(${users.rollNo}, '\\D', '', 'g'), '')::int nulls last`, asc(users.lastName));
    let items = rows.map((r) => {
      const submitted = (r.sub?.attemptCount ?? 0) > 0;
      const status = !r.sub ? 'NOT_STARTED' : r.sub.status === 'DRAFT' && !submitted ? 'DRAFT' : r.sub.status;
      return {
        student: { ...r.student, name: fullName(r.student) },
        submissionId: submitted ? r.sub!.id : null,
        status,
        missing: !submitted,
        attemptCount: r.sub?.attemptCount ?? 0,
        submittedAt: r.submittedAt,
        isLate: !!r.isLate,
        evaluationStatus: r.evalStatus,
        finalMarks: r.finalMarks == null ? null : Number(r.finalMarks),
        autoScore: r.autoScore == null ? null : Number(r.autoScore),
        evaluator: r.evaluatorFirst,
      };
    });
    if (q.status === 'missing') items = items.filter((i) => i.missing);
    else if (q.status === 'late') items = items.filter((i) => i.isLate);
    else if (q.status === 'pending') items = items.filter((i) => !i.missing && !['SUBMITTED', 'APPROVED', 'PUBLISHED'].includes(i.evaluationStatus ?? ''));
    else if (q.status) items = items.filter((i) => i.status === q.status);
    if (q.sort === 'submittedAt') items.sort((x, y) => (+new Date(x.submittedAt ?? 0) - +new Date(y.submittedAt ?? 0)) * (q.order === 'desc' ? -1 : 1));
    if (q.sort === 'marks') items.sort((x, y) => ((x.finalMarks ?? -1) - (y.finalMarks ?? -1)) * (q.order === 'desc' ? -1 : 1));
    const all = rows.length;
    const submittedCount = rows.filter((r) => (r.sub?.attemptCount ?? 0) > 0).length;
    return {
      assignment: { id: asg.id, title: asg.title, maxMarks: asg.maxMarks, dueAt: asg.dueAt, status: asg.status, requiresModeration: asg.requiresModeration, offeringId: asg.offeringId },
      summary: {
        students: all,
        submitted: submittedCount,
        missing: all - submittedCount,
        late: rows.filter((r) => r.isLate).length,
        evaluated: rows.filter((r) => ['SUBMITTED', 'APPROVED', 'PUBLISHED'].includes(r.evalStatus ?? '')).length,
        awaitingModeration: asg.requiresModeration ? rows.filter((r) => r.evalStatus === 'SUBMITTED').length : 0,
        published: rows.filter((r) => r.evalStatus === 'PUBLISHED').length,
        toEvaluate: rows.filter((r) => (r.sub?.attemptCount ?? 0) > 0 && !['SUBMITTED', 'APPROVED', 'PUBLISHED'].includes(r.evalStatus ?? '')).length,
      },
      onlyAssigned,
      items,
      access: { canEvaluateAll: acc.canEvaluateAll, canPublish: acc.canEvaluateAll, canModerate: acc.canAdminister || (u.permissions.has(PERMISSIONS.MARKS_APPROVE) && acc.isOverseer) },
    };
  }

  // ───────── Single submission (evaluator view) ─────────
  async detail(u: AuthUser, submissionId: string) {
    const c = await this.ctx(u, submissionId);
    if (c.isStudentOwner && !c.canRead) return this.submissionsSvc.mine(u, c.asg.id);
    if (!c.canRead) throw notFound('Submission');
    const [student] = await this.db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo, registrationNo: users.registrationNo, email: users.email }).from(users).where(eq(users.id, c.sub.studentId));
    const attempts = await this.db.select().from(submissionAttempts).where(and(eq(submissionAttempts.submissionId, submissionId), eq(submissionAttempts.isFinal, true))).orderBy(asc(submissionAttempts.attemptNo));
    const fileRows = await this.submissionsSvc.attemptFiles(attempts.map((t) => t.id));
    const evs = await this.db.select().from(evaluations).where(eq(evaluations.submissionId, submissionId));
    const crit = evs.length ? await this.db.select().from(evaluationCriteria).where(inArray(evaluationCriteria.evaluationId, evs.map((e) => e.id))) : [];
    const hist = evs.length
      ? await this.db
          .select({ h: gradeHistory, by: sql<string>`(select u.first_name || ' ' || u.last_name from ${users} u where u.id = ${gradeHistory.changedById})` })
          .from(gradeHistory)
          .where(inArray(gradeHistory.evaluationId, evs.map((e) => e.id)))
          .orderBy(desc(gradeHistory.createdAt))
      : [];
    const { questions, rubric } = await this.assignments.questionsAndRubric(c.asg.id);
    // Neighbours (submitted only, same visibility rules) for next/previous navigation.
    const roster = await this.listForAssignment(u, c.asg.id, { order: 'asc' });
    const ids = roster.items.filter((i) => i.submissionId).map((i) => i.submissionId!);
    const idx = ids.indexOf(submissionId);
    const [evaluator] = c.sub.evaluatorId ? await this.db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, c.sub.evaluatorId)) : [];
    return {
      submission: { id: c.sub.id, status: c.sub.status, attemptCount: c.sub.attemptCount, returnNote: c.sub.returnNote, evaluatorId: c.sub.evaluatorId, evaluatorName: fullName(evaluator) },
      student: { ...student, name: fullName(student) },
      assignment: { ...c.asg, questions, rubric },
      attempts: attempts.map((t) => ({
        id: t.id, attemptNo: t.attemptNo, textAnswer: t.textAnswer, answers: t.answers, isLate: t.isLate, lateMinutes: t.lateMinutes, submittedAt: t.submittedAt,
        receiptCode: t.receiptCode, contentHash: t.contentHash, autoScore: t.autoScore, needsManual: t.needsManual, files: fileRows.get(t.id) ?? [],
        evaluation: (() => {
          const e = evs.find((x) => x.attemptId === t.id);
          return e ? { ...e, criteria: crit.filter((k) => k.evaluationId === e.id) } : null;
        })(),
      })),
      history: hist.map((h) => ({ ...h.h, changedBy: h.by })),
      nav: { prev: idx > 0 ? ids[idx - 1] : null, next: idx >= 0 && idx < ids.length - 1 ? ids[idx + 1] : null, position: idx + 1, total: ids.length },
      access: { canEvaluate: c.canEvaluate, canModerate: c.canModerate, canPublish: c.acc.canEvaluateAll, canReopen: c.acc.canAdminister, canReturn: c.canEvaluate },
    };
  }

  // ───────── Save draft ─────────
  async saveDraft(u: AuthUser, submissionId: string, b: EvalInput) {
    const c = await this.ctx(u, submissionId);
    if (!c.canEvaluate) throw c.canRead ? forbidden('This submission is not assigned to you') : notFound('Submission');
    await this.assertMarksUnlocked(c.acc);
    const attempt = await this.latestFinalAttempt(submissionId);
    if (!attempt) throw badRequest('The student has not submitted this assignment yet');
    const existing = await this.currentEvaluation(attempt.id);
    if (existing && !['DRAFT', 'REJECTED'].includes(existing.status)) throw conflict('This evaluation was already submitted. Reopen it to make changes.');
    const { questions, rubric } = await this.assignments.questionsAndRubric(c.asg.id);

    // Compute awarded marks from the marking scheme.
    let awarded: number;
    let criteriaRows: { criterionId: string; awarded: number; comment: string | null }[] = [];
    const fieldErrors: Record<string, string> = {};
    if (rubric.length) {
      const byId = new Map(b.criteria.map((x) => [x.criterionId, x]));
      for (const r of rubric) {
        const given = byId.get(r.id);
        if (!given) fieldErrors[`criteria.${r.id}`] = `Enter marks for “${r.title}”`;
        else if (given.awarded > r.maxMarks) fieldErrors[`criteria.${r.id}`] = `Maximum is ${r.maxMarks}`;
      }
      for (const k of byId.keys()) if (!rubric.some((r) => r.id === k)) fieldErrors.criteria = 'Unknown rubric criterion';
      if (Object.keys(fieldErrors).length) throw badRequest('Please correct the rubric marks', fieldErrors);
      criteriaRows = rubric.map((r) => ({ criterionId: r.id, awarded: byId.get(r.id)!.awarded, comment: byId.get(r.id)!.comment ?? null }));
      awarded = criteriaRows.reduce((s, x) => s + x.awarded, 0);
    } else if (questions.length) {
      let sum = 0;
      for (const q of questions) {
        const v = b.questionMarks[q.id];
        if (v === undefined) {
          fieldErrors[`questionMarks.${q.id}`] = `Enter marks for question ${q.position}`;
          continue;
        }
        if (v > q.marks) fieldErrors[`questionMarks.${q.id}`] = `Maximum is ${q.marks}`;
        sum += v;
      }
      if (Object.keys(fieldErrors).length) throw badRequest('Please correct the question marks', fieldErrors);
      awarded = Math.max(0, sum);
      // Questions + an extra overall component (e.g. attached file) — allow manual override total within max.
      if (b.awardedMarks != null && b.awardedMarks !== awarded) awarded = b.awardedMarks;
    } else {
      if (b.awardedMarks == null) throw badRequest('Enter the marks awarded', { awardedMarks: 'Required' });
      awarded = b.awardedMarks;
    }
    if (awarded > c.asg.maxMarks + 1e-9) throw badRequest(`Marks cannot exceed ${c.asg.maxMarks}`, { awardedMarks: `Maximum is ${c.asg.maxMarks}` });
    awarded = round2(awarded);
    const penaltyPct = c.asg.latePolicy === 'ALLOW_WITH_PENALTY' && b.applyLatePenalty ? c.asg.latePenaltyPercent : 0;
    const { final, penalty } = applyLatePenalty(awarded, penaltyPct, attempt.isLate);

    const evaluation = await this.db.transaction(async (tx) => {
      const values = {
        awardedMarks: awarded,
        latePenalty: penalty,
        finalMarks: final,
        questionMarks: questions.length ? b.questionMarks : null,
        feedback: b.feedback ?? null,
        status: 'DRAFT' as const,
      };
      let ev: EvalRow;
      if (existing) {
        [ev] = await tx.update(evaluations).set({ ...values, evaluatorId: u.id }).where(eq(evaluations.id, existing.id)).returning();
      } else {
        [ev] = await tx.insert(evaluations).values({ ...values, submissionId, attemptId: attempt.id, evaluatorId: u.id }).returning();
      }
      await tx.delete(evaluationCriteria).where(eq(evaluationCriteria.evaluationId, ev.id));
      if (criteriaRows.length) await tx.insert(evaluationCriteria).values(criteriaRows.map((r) => ({ ...r, evaluationId: ev.id })));
      if (!existing || existing.finalMarks !== ev.finalMarks || existing.status !== ev.status) await this.history(tx, ev, u.id, existing ? 'draft_updated' : 'draft_created', existing, ev, b.reason);
      await tx.update(submissions).set({ status: 'UNDER_EVALUATION' }).where(eq(submissions.id, submissionId));
      return ev;
    });
    return evaluation;
  }

  // ───────── Transitions ─────────
  private async transition(u: AuthUser, submissionId: string, fn: (c: Awaited<ReturnType<EvaluationsService['ctx']>>, ev: EvalRow, tx: Tx) => Promise<Partial<EvalRow> & { action: string; reason?: string | null; subStatus?: 'UNDER_EVALUATION' | 'EVALUATED' | 'PUBLISHED' }>) {
    const c = await this.ctx(u, submissionId);
    if (!c.canRead) throw notFound('Submission');
    await this.assertMarksUnlocked(c.acc);
    const attempt = await this.latestFinalAttempt(submissionId);
    const ev = attempt ? await this.currentEvaluation(attempt.id) : null;
    if (!ev) throw badRequest('Save an evaluation first');
    return this.db.transaction(async (tx) => {
      const { action, reason, subStatus, ...patch } = await fn(c, ev, tx);
      const [after] = await tx.update(evaluations).set(patch).where(eq(evaluations.id, ev.id)).returning();
      await this.history(tx, ev, u.id, action, ev, after, reason);
      if (subStatus) await tx.update(submissions).set({ status: subStatus }).where(eq(submissions.id, submissionId));
      await this.audit.log({ actorId: u.id, action: `evaluation.${action}`, entityType: 'Evaluation', entityId: ev.id, before: { status: ev.status, finalMarks: ev.finalMarks }, after: { status: after.status, finalMarks: after.finalMarks, reason } }, tx);
      return { evaluation: after, ctx: c };
    });
  }

  async submit(u: AuthUser, submissionId: string) {
    const { evaluation, ctx } = await this.transition(u, submissionId, async (c, ev) => {
      if (!c.canEvaluate) throw forbidden('This submission is not assigned to you');
      if (!['DRAFT', 'REJECTED'].includes(ev.status)) throw conflict(`Evaluation is already ${ev.status.toLowerCase()}`);
      return { action: 'submitted', status: 'SUBMITTED', submittedAt: new Date(), evaluatorId: u.id, subStatus: 'EVALUATED' };
    });
    if (ctx.asg.requiresModeration) {
      const owners = (await this.db.select({ id: courseStaff.userId }).from(courseStaff).where(and(eq(courseStaff.offeringId, ctx.asg.offeringId), eq(courseStaff.role, 'OWNER')))).map((r) => r.id).filter((id) => id !== u.id);
      await this.notifications.notify({ userIds: owners, type: 'evaluation.awaiting_moderation', title: `Marks awaiting moderation: ${ctx.asg.title}`, link: `/faculty/assignments/${ctx.asg.id}/submissions?status=awaiting` });
    }
    return evaluation;
  }

  async moderate(u: AuthUser, submissionId: string, decision: 'APPROVE' | 'REJECT', note: string | null) {
    const { evaluation, ctx } = await this.transition(u, submissionId, async (c, ev) => {
      if (!c.canModerate) throw forbidden('Only the course owner or HOD can moderate marks');
      if (!c.asg.requiresModeration) throw badRequest('This assignment does not use moderation');
      if (ev.status !== 'SUBMITTED') throw conflict('Only submitted evaluations can be moderated');
      if (ev.evaluatorId === u.id && !c.acc.isAdmin) throw forbidden('You cannot moderate your own evaluation');
      if (decision === 'REJECT' && !note) throw badRequest('Add a note explaining what should change', { note: 'Required when sending back' });
      return decision === 'APPROVE'
        ? { action: 'approved', status: 'APPROVED', approvedById: u.id, approvedAt: new Date(), moderationNote: note, reason: note }
        : { action: 'rejected', status: 'REJECTED', moderationNote: note, reason: note, subStatus: 'UNDER_EVALUATION' };
    });
    if (decision === 'REJECT')
      await this.notifications.notify({ userIds: [evaluation.evaluatorId], type: 'evaluation.rejected', title: `Moderator sent back an evaluation: ${ctx.asg.title}`, body: note ?? undefined, link: `/faculty/submissions/${submissionId}/evaluate` });
    return evaluation;
  }

  async reopen(u: AuthUser, submissionId: string, reason: string) {
    const { evaluation, ctx } = await this.transition(u, submissionId, async (c, ev) => {
      if (ev.status === 'PUBLISHED' && !c.acc.canAdminister) throw forbidden('Only the course owner or an administrator can reopen published marks');
      if (ev.status !== 'PUBLISHED' && !c.acc.canEvaluateAll && !(c.canEvaluate && ev.evaluatorId === u.id)) throw forbidden();
      if (ev.status === 'DRAFT') throw conflict('Evaluation is already open');
      return { action: 'reopened', status: 'DRAFT', reason, approvedById: null, approvedAt: null, publishedAt: null, publishedById: null, subStatus: 'UNDER_EVALUATION' };
    });
    if (ctx.sub.status === 'PUBLISHED')
      await this.notifications.notify({ userIds: [ctx.sub.studentId], type: 'marks.reopened', title: `Marks under revision: ${ctx.asg.title}`, body: 'Your teacher is reviewing this result again. You will be notified when it is republished.', link: `/student/assignments/${ctx.asg.id}` });
    return evaluation;
  }

  async returnForRevision(u: AuthUser, submissionId: string, note: string) {
    const c = await this.ctx(u, submissionId);
    if (!c.canEvaluate) throw c.canRead ? forbidden() : notFound('Submission');
    const attempt = await this.latestFinalAttempt(submissionId);
    if (!attempt) throw badRequest('Nothing has been submitted yet');
    const ev = await this.currentEvaluation(attempt.id);
    if (ev && ev.status === 'PUBLISHED') throw conflict('Marks are already published. Reopen them first.');
    if (c.sub.status === 'RETURNED') throw conflict('Already returned to the student');
    await this.db.transaction(async (tx) => {
      await tx.update(submissions).set({ status: 'RETURNED', returnNote: note }).where(eq(submissions.id, submissionId));
      await this.audit.log({ actorId: u.id, action: 'submission.returned', entityType: 'Submission', entityId: submissionId, after: { note, attemptNo: attempt.attemptNo } }, tx);
    });
    await this.notifications.notify({ userIds: [c.sub.studentId], type: 'submission.returned', title: `Returned for revision: ${c.asg.title}`, body: note, link: `/student/assignments/${c.asg.id}`, email: true });
    return { ok: true };
  }

  /** Publishes every ready evaluation (SUBMITTED w/o moderation, APPROVED with moderation) for an assignment. */
  async publish(u: AuthUser, assignmentId: string, submissionIds?: string[]) {
    const asg = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, asg.offeringId);
    if (!acc.canEvaluateAll) throw acc.canView ? forbidden('Only course owners and instructors can publish marks') : notFound('Assignment');
    await this.assertMarksUnlocked(acc);
    const ready = asg.requiresModeration ? ['APPROVED'] : ['SUBMITTED', 'APPROVED'];
    const conds: SQL[] = [eq(submissions.assignmentId, assignmentId), inArray(evaluations.status, ready as ('APPROVED' | 'SUBMITTED')[])];
    if (submissionIds?.length) conds.push(inArray(submissions.id, submissionIds));
    // Only the evaluation of each submission's latest final attempt is publishable.
    conds.push(sql`${evaluations.attemptId} = (select t.id from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.is_final order by t.attempt_no desc limit 1)`);
    const rows = await this.db.select({ ev: evaluations, sub: submissions }).from(evaluations).innerJoin(submissions, eq(submissions.id, evaluations.submissionId)).where(and(...conds));
    if (!rows.length) throw badRequest(asg.requiresModeration ? 'No approved evaluations are ready to publish' : 'No submitted evaluations are ready to publish');
    const now = new Date();
    await this.db.transaction(async (tx) => {
      for (const r of rows) {
        const [after] = await tx.update(evaluations).set({ status: 'PUBLISHED', publishedAt: now, publishedById: u.id }).where(eq(evaluations.id, r.ev.id)).returning();
        await this.history(tx, r.ev, u.id, 'published', r.ev, after);
        await tx.update(submissions).set({ status: 'PUBLISHED' }).where(eq(submissions.id, r.sub.id));
      }
      await this.audit.log({ actorId: u.id, action: 'marks.published', entityType: 'Assignment', entityId: assignmentId, after: { count: rows.length, submissionIds: rows.map((r) => r.sub.id) } }, tx);
    });
    await this.notifications.notify({ userIds: rows.map((r) => r.sub.studentId), type: 'marks.published', title: `Marks published: ${asg.title}`, body: acc.offering.title, link: `/student/assignments/${assignmentId}`, email: true });
    return { published: rows.length };
  }

  async assignEvaluator(u: AuthUser, assignmentId: string, evaluatorId: string, submissionIds: string[]) {
    const asg = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, asg.offeringId);
    if (!acc.canManage) throw acc.canView ? forbidden() : notFound('Assignment');
    const [s] = await this.db.select().from(courseStaff).where(and(eq(courseStaff.offeringId, asg.offeringId), eq(courseStaff.userId, evaluatorId)));
    if (!s) throw badRequest('Add this person to the course staff as an evaluator first');
    const res = await this.db
      .update(submissions)
      .set({ evaluatorId })
      .where(and(eq(submissions.assignmentId, assignmentId), inArray(submissions.id, submissionIds)))
      .returning({ id: submissions.id });
    await this.audit.log({ actorId: u.id, action: 'submission.evaluator_assigned', entityType: 'Assignment', entityId: assignmentId, after: { evaluatorId, submissionIds: res.map((r) => r.id) } });
    await this.notifications.notify({ userIds: [evaluatorId], type: 'evaluation.assigned', title: `${res.length} submission(s) assigned to you: ${asg.title}`, link: '/evaluator/dashboard' });
    return { assigned: res.length };
  }

  /** Evaluator workload across all courses: submissions assigned to me that still need work. */
  async myQueue(u: AuthUser) {
    const rows = await this.db
      .select({
        submissionId: submissions.id,
        status: submissions.status,
        assignmentId: assignments.id,
        assignmentTitle: assignments.title,
        maxMarks: assignments.maxMarks,
        dueAt: assignments.dueAt,
        offeringId: offerings.id,
        offeringTitle: offerings.title,
        courseCode: courses.code,
        lastSubmittedAt: submissions.lastSubmittedAt,
        studentName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
        rollNo: users.rollNo,
      })
      .from(submissions)
      .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
      .innerJoin(offerings, eq(offerings.id, assignments.offeringId))
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .innerJoin(users, eq(users.id, submissions.studentId))
      .where(and(eq(submissions.evaluatorId, u.id), isNotNull(submissions.lastSubmittedAt)))
      .orderBy(asc(submissions.lastSubmittedAt))
      .limit(500);
    const pending = rows.filter((r) => ['SUBMITTED', 'SUBMITTED_LATE', 'RESUBMITTED', 'UNDER_EVALUATION'].includes(r.status));
    const done = rows.filter((r) => ['EVALUATED', 'PUBLISHED'].includes(r.status));
    return { pending, done: done.slice(0, 50), counts: { pending: pending.length, done: done.length, returned: rows.filter((r) => r.status === 'RETURNED').length } };
  }

  /** Moderation queue for course owners / HODs. */
  async moderationQueue(u: AuthUser) {
    const rows = await this.db
      .select({
        submissionId: submissions.id,
        assignmentId: assignments.id,
        assignmentTitle: assignments.title,
        offeringId: offerings.id,
        offeringTitle: offerings.title,
        departmentId: courses.departmentId,
        finalMarks: evaluations.finalMarks,
        maxMarks: assignments.maxMarks,
        evaluatorId: evaluations.evaluatorId,
        submittedAt: evaluations.submittedAt,
        studentName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
        isOwner: sql<boolean>`exists (select 1 from ${courseStaff} cs where cs.offering_id = ${offerings.id} and cs.user_id = ${u.id} and cs.role = 'OWNER')`,
      })
      .from(evaluations)
      .innerJoin(submissions, eq(submissions.id, evaluations.submissionId))
      .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
      .innerJoin(offerings, eq(offerings.id, assignments.offeringId))
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .innerJoin(users, eq(users.id, submissions.studentId))
      .where(and(eq(evaluations.status, 'SUBMITTED'), eq(assignments.requiresModeration, true), eq(courses.institutionId, u.institutionId)))
      .orderBy(asc(evaluations.submittedAt))
      .limit(500);
    const isAdmin = u.permissions.has(PERMISSIONS.COURSES_MANAGE_ALL);
    const hod = u.permissions.has(PERMISSIONS.MARKS_APPROVE);
    return rows.filter((r) => r.evaluatorId !== u.id && (isAdmin || r.isOwner || (hod && (!u.departmentId || r.departmentId === u.departmentId))));
  }
}
