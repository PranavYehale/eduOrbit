import { Inject, Injectable } from '@nestjs/common';
import { gradeAll } from '@eduorbit/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db, Tx } from '../db/client';
import { assignments, evaluationCriteria, evaluations, files, rubricCriteria, submissionAttempts, submissionFiles, submissions } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { friendlyCode, sha256 } from '../common/crypto';
import { badRequest, forbidden, notFound } from '../common/http';
import { FilesService } from '../files/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentRow, AssignmentsService } from './assignments.service';

export interface Eligibility {
  canEdit: boolean;
  canSubmit: boolean;
  reason: string | null;
  isLateNow: boolean;
  effectiveDueAt: Date;
  hardCloseAt: Date | null;
  attemptsUsed: number;
  attemptsAllowed: number;
}

/**
 * Pure deadline/attempt rules (unit tested). All times compared on the server clock.
 *  - Not open before startAt.
 *  - effective due = dueAt + grace period. Submitting after it is "late".
 *  - Late submissions: DISALLOW → blocked; ALLOW / ALLOW_WITH_PENALTY → accepted until closeAt (if set).
 *  - CLOSED/ARCHIVED assignments accept nothing.
 *  - Attempts: maxAttempts final submissions, plus one extra each time staff return the work for revision.
 */
export function eligibility(a: Pick<AssignmentRow, 'status' | 'startAt' | 'dueAt' | 'gracePeriodMinutes' | 'latePolicy' | 'closeAt' | 'maxAttempts'>, sub: { status: string; attemptCount: number } | null, now = new Date()): Eligibility {
  const effectiveDueAt = new Date(a.dueAt.getTime() + a.gracePeriodMinutes * 60_000);
  const isLateNow = now > effectiveDueAt;
  const attemptsUsed = sub?.attemptCount ?? 0;
  const returned = sub?.status === 'RETURNED';
  const base = { isLateNow, effectiveDueAt, hardCloseAt: a.closeAt, attemptsUsed, attemptsAllowed: a.maxAttempts };
  const block = (reason: string) => ({ ...base, canEdit: false, canSubmit: false, reason });
  if (a.status !== 'PUBLISHED') return block(a.status === 'CLOSED' ? 'This assignment is closed for submissions.' : 'This assignment is not open.');
  if (a.startAt && now < a.startAt) return block(`Submissions open on ${a.startAt.toISOString()}.`);
  if (a.closeAt && now > a.closeAt) return block('The submission window has closed.');
  if (isLateNow && a.latePolicy === 'DISALLOW') return block('The deadline has passed and late submissions are not accepted.');
  if (sub && ['EVALUATED', 'PUBLISHED', 'UNDER_EVALUATION'].includes(sub.status) && !returned) return block('Your submission has been evaluated.');
  if (!returned && attemptsUsed >= a.maxAttempts) return block(a.maxAttempts === 1 ? 'You have already submitted this assignment.' : `You have used all ${a.maxAttempts} attempts.`);
  return { ...base, canEdit: true, canSubmit: true, reason: null };
}

@Injectable()
export class SubmissionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly files: FilesService,
    private readonly assignments: AssignmentsService,
  ) {}

  private async learnerAssignment(u: AuthUser, assignmentId: string) {
    const a = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, a.offeringId);
    if (!acc.isLearner || !['PUBLISHED', 'CLOSED'].includes(a.status)) {
      if (acc.canView) throw forbidden('Only enrolled students can submit work');
      throw notFound('Assignment');
    }
    if (acc.enrollmentStatus !== 'ACTIVE') throw forbidden('Your enrollment in this course is not active');
    return { a, acc };
  }

  async attemptFiles(attemptIds: string[]) {
    if (!attemptIds.length) return new Map<string, { id: string; name: string; mimeType: string; sizeBytes: number; sha256: string }[]>();
    const rows = await this.db
      .select({ attemptId: submissionFiles.attemptId, id: files.id, name: files.originalName, mimeType: files.mimeType, sizeBytes: files.sizeBytes, sha256: files.sha256 })
      .from(submissionFiles)
      .innerJoin(files, eq(files.id, submissionFiles.fileId))
      .where(inArray(submissionFiles.attemptId, attemptIds));
    const m = new Map<string, typeof rows>();
    for (const r of rows) m.set(r.attemptId, [...(m.get(r.attemptId) ?? []), r]);
    return m;
  }

  /** Student view of their own submission: attempts, draft, eligibility and PUBLISHED results only. */
  async mine(u: AuthUser, assignmentId: string) {
    const a = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, a.offeringId);
    if (!acc.isLearner) throw acc.canView ? forbidden('Only enrolled students have submissions') : notFound('Assignment');
    const [sub] = await this.db.select().from(submissions).where(and(eq(submissions.assignmentId, assignmentId), eq(submissions.studentId, u.id)));
    const attempts = sub ? await this.db.select().from(submissionAttempts).where(eq(submissionAttempts.submissionId, sub.id)).orderBy(asc(submissionAttempts.attemptNo)) : [];
    const fileMap = await this.attemptFiles(attempts.map((t) => t.id));
    const published = sub
      ? await this.db.select().from(evaluations).where(and(eq(evaluations.submissionId, sub.id), eq(evaluations.status, 'PUBLISHED'))).orderBy(desc(evaluations.publishedAt)).limit(1)
      : [];
    let result = null;
    if (published[0]) {
      const ev = published[0];
      const crit = await this.db
        .select({ title: rubricCriteria.title, maxMarks: rubricCriteria.maxMarks, awarded: evaluationCriteria.awarded, comment: evaluationCriteria.comment })
        .from(evaluationCriteria)
        .innerJoin(rubricCriteria, eq(rubricCriteria.id, evaluationCriteria.criterionId))
        .where(eq(evaluationCriteria.evaluationId, ev.id))
        .orderBy(asc(rubricCriteria.position));
      result = { attemptId: ev.attemptId, awardedMarks: ev.awardedMarks, latePenalty: ev.latePenalty, finalMarks: ev.finalMarks, maxMarks: a.maxMarks, feedback: ev.feedback, questionMarks: ev.questionMarks, criteria: crit, publishedAt: ev.publishedAt };
    }
    const elig = eligibility(a, sub ? { status: sub.status, attemptCount: sub.attemptCount } : null);
    const shape = (t: (typeof attempts)[number]) => ({
      id: t.id,
      attemptNo: t.attemptNo,
      isFinal: t.isFinal,
      textAnswer: t.textAnswer,
      answers: t.answers,
      isLate: t.isLate,
      lateMinutes: t.lateMinutes,
      submittedAt: t.submittedAt,
      receiptCode: t.receiptCode,
      contentHash: t.contentHash,
      files: fileMap.get(t.id) ?? [],
      updatedAt: t.updatedAt,
    });
    return {
      submissionId: sub?.id ?? null,
      status: sub?.status ?? 'NOT_STARTED',
      returnNote: sub?.status === 'RETURNED' ? sub.returnNote : null,
      attempts: attempts.filter((t) => t.isFinal).map(shape),
      draft: attempts.find((t) => !t.isFinal) ? shape(attempts.find((t) => !t.isFinal)!) : null,
      eligibility: elig,
      result,
    };
  }

  private async getOrCreateSubmission(tx: Tx, assignmentId: string, studentId: string) {
    await tx.insert(submissions).values({ assignmentId, studentId, status: 'DRAFT' }).onConflictDoNothing();
    // Row lock serialises concurrent saves/submits for the same student & assignment.
    const [sub] = await tx.select().from(submissions).where(and(eq(submissions.assignmentId, assignmentId), eq(submissions.studentId, studentId))).for('update');
    return sub;
  }

  private validateContent(a: AssignmentRow, b: { textAnswer?: string | null; answers?: Record<string, unknown> | null; fileIds: string[] }, final: boolean, questionIds: string[]) {
    if (b.textAnswer && !a.allowTextAnswer && a.kind !== 'PROGRAMMING') throw badRequest('This assignment does not accept typed answers');
    if (b.fileIds.length && !a.allowFileUpload) throw badRequest('This assignment does not accept file uploads');
    if (b.fileIds.length > a.maxFiles) throw badRequest(`You can attach at most ${a.maxFiles} file(s)`);
    if (b.answers) for (const k of Object.keys(b.answers)) if (!questionIds.includes(k) && !k.startsWith('code')) throw badRequest('Answer refers to an unknown question');
    if (final) {
      const answered = b.answers && Object.values(b.answers).some((v) => v !== null && v !== '' && !(Array.isArray(v) && !v.length));
      if (!b.textAnswer?.trim() && !b.fileIds.length && !answered) throw badRequest('Your submission is empty. Add an answer or attach a file.');
    }
  }

  async saveDraft(u: AuthUser, assignmentId: string, b: { textAnswer?: string | null; answers?: Record<string, unknown> | null; fileIds: string[] }) {
    const { a } = await this.learnerAssignment(u, assignmentId);
    const { questions } = await this.assignments.questionsAndRubric(assignmentId);
    this.validateContent(a, b, false, questions.map((q) => q.id));
    const claimed = await this.files.claim(u, b.fileIds, 'SUBMISSION');
    const result = await this.db.transaction(async (tx) => {
      const sub = await this.getOrCreateSubmission(tx, assignmentId, u.id);
      const elig = eligibility(a, sub.attemptCount ? { status: sub.status, attemptCount: sub.attemptCount } : null);
      if (!elig.canEdit) throw badRequest(elig.reason ?? 'Submissions are closed');
      let [draft] = await tx.select().from(submissionAttempts).where(and(eq(submissionAttempts.submissionId, sub.id), eq(submissionAttempts.isFinal, false)));
      if (!draft) [draft] = await tx.insert(submissionAttempts).values({ submissionId: sub.id, attemptNo: sub.attemptCount + 1 }).returning();
      await tx.update(submissionAttempts).set({ textAnswer: b.textAnswer ?? null, answers: b.answers ?? null }).where(eq(submissionAttempts.id, draft.id));
      await tx.delete(submissionFiles).where(eq(submissionFiles.attemptId, draft.id));
      if (claimed.length) await tx.insert(submissionFiles).values(claimed.map((f) => ({ attemptId: draft.id, fileId: f.id })));
      return { draftId: draft.id };
    });
    return { ok: true, ...result, savedAt: new Date() };
  }

  async submit(u: AuthUser, assignmentId: string, b: { textAnswer?: string | null; answers?: Record<string, unknown> | null; fileIds: string[] }) {
    const { a, acc } = await this.learnerAssignment(u, assignmentId);
    const { questions } = await this.assignments.questionsAndRubric(assignmentId);
    this.validateContent(a, b, true, questions.map((q) => q.id));
    const claimed = await this.files.claim(u, b.fileIds, 'SUBMISSION');
    const now = new Date();
    const out = await this.db.transaction(async (tx) => {
      const sub = await this.getOrCreateSubmission(tx, assignmentId, u.id);
      const elig = eligibility(a, sub.attemptCount ? { status: sub.status, attemptCount: sub.attemptCount } : null, now);
      if (!elig.canSubmit) throw badRequest(elig.reason ?? 'Submissions are closed');
      let [draft] = await tx.select().from(submissionAttempts).where(and(eq(submissionAttempts.submissionId, sub.id), eq(submissionAttempts.isFinal, false)));
      if (!draft) [draft] = await tx.insert(submissionAttempts).values({ submissionId: sub.id, attemptNo: sub.attemptCount + 1 }).returning();
      await tx.delete(submissionFiles).where(eq(submissionFiles.attemptId, draft.id));
      if (claimed.length) {
        await tx.insert(submissionFiles).values(claimed.map((f) => ({ attemptId: draft.id, fileId: f.id })));
        await tx.update(files).set({ attachedAt: now }).where(inArray(files.id, claimed.map((f) => f.id)));
      }
      const graded = gradeAll(
        questions.map((q) => ({ id: q.id, type: q.type, marks: q.marks, negativeMarks: q.negativeMarks, correct: q.correct, pairs: q.pairs })),
        b.answers ?? {},
      );
      const needsManual = graded.needsManual || questions.length === 0 || !!b.textAnswer?.trim() || claimed.length > 0;
      const lateMinutes = elig.isLateNow ? Math.ceil((now.getTime() - a.dueAt.getTime()) / 60_000) : 0;
      const contentHash = sha256(JSON.stringify({ t: b.textAnswer ?? '', a: b.answers ?? {}, f: claimed.map((f) => f.sha256).sort() }));
      const receiptCode = `EO-${friendlyCode(10)}`;
      const [attempt] = await tx
        .update(submissionAttempts)
        .set({
          textAnswer: b.textAnswer ?? null,
          answers: b.answers ?? null,
          isFinal: true,
          isLate: elig.isLateNow,
          lateMinutes,
          submittedAt: now,
          receiptCode,
          contentHash,
          autoScore: questions.length ? graded.autoTotal : null,
          needsManual,
        })
        .where(eq(submissionAttempts.id, draft.id))
        .returning();
      const status = sub.attemptCount > 0 ? 'RESUBMITTED' : elig.isLateNow ? 'SUBMITTED_LATE' : 'SUBMITTED';
      await tx
        .update(submissions)
        .set({
          status,
          attemptCount: sub.attemptCount + 1,
          returnNote: null,
          firstSubmittedAt: sub.firstSubmittedAt ?? now,
          lastSubmittedAt: now,
          evaluatorId: sub.evaluatorId ?? a.defaultEvaluatorId ?? null,
        })
        .where(eq(submissions.id, sub.id));
      // Objective-only work is pre-graded into a draft evaluation that staff review & publish.
      if (questions.length && !needsManual) {
        const qm = Object.fromEntries(Object.entries(graded.perQuestion).map(([k, v]) => [k, v.awarded ?? 0]));
        await tx.insert(evaluations).values({
          submissionId: sub.id,
          attemptId: attempt.id,
          evaluatorId: a.defaultEvaluatorId ?? a.createdById,
          status: 'DRAFT',
          awardedMarks: Math.min(a.maxMarks, graded.autoTotal),
          finalMarks: Math.min(a.maxMarks, graded.autoTotal),
          questionMarks: qm,
          feedback: null,
        });
      }
      await this.audit.log({ actorId: u.id, action: sub.attemptCount > 0 ? 'submission.resubmitted' : 'submission.submitted', entityType: 'Submission', entityId: sub.id, after: { attemptNo: attempt.attemptNo, isLate: attempt.isLate, receiptCode, contentHash, files: claimed.map((f) => f.id) } }, tx);
      return { submissionId: sub.id, attempt, status };
    });
    await this.notifications.notify({
      userIds: [u.id],
      type: 'submission.received',
      title: `Submission received: ${a.title}`,
      body: `Receipt ${out.attempt.receiptCode}${out.attempt.isLate ? ' · submitted late' : ''}`,
      link: `/student/assignments/${assignmentId}`,
    });
    return {
      submissionId: out.submissionId,
      status: out.status,
      receipt: {
        receiptCode: out.attempt.receiptCode,
        attemptNo: out.attempt.attemptNo,
        submittedAt: out.attempt.submittedAt,
        isLate: out.attempt.isLate,
        lateMinutes: out.attempt.lateMinutes,
        contentHash: out.attempt.contentHash,
        assignment: a.title,
        course: acc.offering.title,
        files: claimed.map((f) => ({ name: f.originalName, sizeBytes: f.sizeBytes, sha256: f.sha256 })),
      },
    };
  }

  /** Results across all courses for the student (published marks only). */
  async myResults(u: AuthUser) {
    const rows = await this.db.execute<{
      assignment_id: string; title: string; offering_id: string; offering_title: string; max_marks: string; final_marks: string; late_penalty: string; published_at: Date; feedback: string | null; due_at: Date;
    }>(sql`
      select a.id as assignment_id, a.title, a.offering_id, o.title as offering_title, a.max_marks, e.final_marks, e.late_penalty, e.published_at, e.feedback, a.due_at
      from evaluations e
      join submissions s on s.id = e.submission_id
      join assignments a on a.id = s.assignment_id
      join course_offerings o on o.id = a.offering_id
      where s.student_id = ${u.id} and e.status = 'PUBLISHED'
      order by e.published_at desc
      limit 500`);
    return rows.rows.map((r) => ({
      assignmentId: r.assignment_id,
      title: r.title,
      offeringId: r.offering_id,
      offeringTitle: r.offering_title,
      maxMarks: Number(r.max_marks),
      finalMarks: Number(r.final_marks),
      latePenalty: Number(r.late_penalty),
      percent: Math.round((Number(r.final_marks) / Number(r.max_marks)) * 1000) / 10,
      publishedAt: r.published_at,
      feedback: r.feedback,
      dueAt: r.due_at,
    }));
  }
}
