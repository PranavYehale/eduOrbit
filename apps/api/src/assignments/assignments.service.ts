import { Inject, Injectable } from '@nestjs/common';
import { AssignmentInput, assignmentBaseSchema, assignmentRefinements } from '@eduorbit/shared';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db, Tx } from '../db/client';
import {
  assessmentComponents,
  assignmentQuestions,
  assignments,
  courseStaff,
  evaluations,
  rubricCriteria,
  submissionAttempts,
  submissions,
  units,
} from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, conflict, forbidden, notFound } from '../common/http';
import { enrolledStudentIds } from '../common/queries';
import { NotificationsService } from '../notifications/notifications.service';

export type AssignmentRow = typeof assignments.$inferSelect;
export const assignmentUpdateSchema = assignmentBaseSchema.partial().superRefine(assignmentRefinements);


@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async load(id: string) {
    const [a] = await this.db.select().from(assignments).where(eq(assignments.id, id));
    if (!a) throw notFound('Assignment');
    return a;
  }

  async questionsAndRubric(assignmentId: string) {
    const [qs, rc] = await Promise.all([
      this.db.select().from(assignmentQuestions).where(eq(assignmentQuestions.assignmentId, assignmentId)).orderBy(asc(assignmentQuestions.position)),
      this.db.select().from(rubricCriteria).where(eq(rubricCriteria.assignmentId, assignmentId)).orderBy(asc(rubricCriteria.position)),
    ]);
    return { questions: qs, rubric: rc };
  }

  /** Student-safe question shape: no answer key; MATCH right-hand side shuffled deterministically. */
  static publicQuestion(q: typeof assignmentQuestions.$inferSelect) {
    const rights = (q.pairs ?? []).map((p) => p.right);
    const shuffled = [...rights].sort((x, y) => hashStr(q.id + x) - hashStr(q.id + y));
    return {
      id: q.id,
      position: q.position,
      type: q.type,
      prompt: q.prompt,
      options: q.options,
      matchLeft: q.type === 'MATCH' ? (q.pairs ?? []).map((p) => p.left) : undefined,
      matchRight: q.type === 'MATCH' ? shuffled : undefined,
      marks: q.marks,
      negativeMarks: q.negativeMarks,
    };
  }

  private async validateRefs(offeringId: string, schemeId: string | null, b: Partial<AssignmentInput>) {
    if (b.unitId) {
      const [un] = await this.db.select().from(units).where(and(eq(units.id, b.unitId), eq(units.offeringId, offeringId)));
      if (!un) throw badRequest('Unknown unit', { unitId: 'Unknown unit' });
    }
    if (b.defaultEvaluatorId) {
      const [s] = await this.db.select().from(courseStaff).where(and(eq(courseStaff.offeringId, offeringId), eq(courseStaff.userId, b.defaultEvaluatorId)));
      if (!s) throw badRequest('The evaluator must be staff on this course', { defaultEvaluatorId: 'Add this person to the course staff first' });
    }
    if (b.assessmentComponentId) {
      if (!schemeId) throw badRequest('This course has no assessment scheme', { assessmentComponentId: 'No scheme configured' });
      const [c] = await this.db.select().from(assessmentComponents).where(and(eq(assessmentComponents.id, b.assessmentComponentId), eq(assessmentComponents.schemeId, schemeId)));
      if (!c) throw badRequest('Component is not part of this course’s scheme', { assessmentComponentId: 'Invalid component' });
    }
  }

  private async writeQuestionsAndRubric(tx: Tx, assignmentId: string, b: Partial<AssignmentInput>) {
    if (b.questions) {
      await tx.delete(assignmentQuestions).where(eq(assignmentQuestions.assignmentId, assignmentId));
      if (b.questions.length)
        await tx.insert(assignmentQuestions).values(
          b.questions.map((q, i) => ({
            assignmentId,
            position: i + 1,
            type: q.type,
            prompt: q.prompt,
            options: q.options ?? null,
            pairs: q.pairs ?? null,
            correct: (q.correct ?? null) as unknown,
            marks: q.marks,
            negativeMarks: q.negativeMarks,
          })),
        );
    }
    if (b.rubric) {
      await tx.delete(rubricCriteria).where(eq(rubricCriteria.assignmentId, assignmentId));
      if (b.rubric.length)
        await tx.insert(rubricCriteria).values(b.rubric.map((c, i) => ({ assignmentId, title: c.title, description: c.description, maxMarks: c.maxMarks, position: i + 1 })));
    }
  }

  async create(u: AuthUser, offeringId: string, b: AssignmentInput) {
    const a = await this.access.assertManage(u, offeringId);
    if (a.offering.status === 'ARCHIVED') throw badRequest('This course is archived');
    await this.validateRefs(offeringId, a.offering.assessmentSchemeId, b);
    const { questions: _q, rubric: _r, ...fields } = b;
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(assignments).values({ ...fields, offeringId, status: 'DRAFT', createdById: u.id }).returning();
      await this.writeQuestionsAndRubric(tx, row.id, b);
      await this.audit.log({ actorId: u.id, action: 'assignment.created', entityType: 'Assignment', entityId: row.id, after: b }, tx);
      return row;
    });
  }

  async update(u: AuthUser, id: string, b: z.infer<typeof assignmentUpdateSchema>) {
    const before = await this.load(id);
    const a = await this.access.assertManage(u, before.offeringId);
    if (before.status === 'ARCHIVED') throw badRequest('Archived assignments cannot be edited');
    const [{ n: finals }] = await this.db
      .select({ n: count() })
      .from(submissionAttempts)
      .innerJoin(submissions, eq(submissions.id, submissionAttempts.submissionId))
      .where(and(eq(submissions.assignmentId, id), eq(submissionAttempts.isFinal, true)));
    const merged = { ...before, ...b } as AssignmentInput;
    // Re-validate combined state (e.g. new dueAt vs existing startAt; question totals vs maxMarks).
    const existing = await this.questionsAndRubric(id);
    const normQ = (qs: { type: string; prompt: string; options?: unknown; pairs?: unknown; correct?: unknown; marks: number; negativeMarks?: number }[]) =>
      JSON.stringify(qs.map((q) => [q.type, q.prompt, q.options ?? null, q.pairs ?? null, q.correct ?? null, Number(q.marks), Number(q.negativeMarks ?? 0)]));
    const normR = (rs: { title: string; maxMarks: number }[]) => JSON.stringify(rs.map((r) => [r.title, Number(r.maxMarks)]));
    if (finals > 0) {
      const changed: string[] = [];
      if (b.maxMarks !== undefined && Number(b.maxMarks) !== Number(before.maxMarks)) changed.push('maximum marks');
      if (b.kind !== undefined && b.kind !== before.kind) changed.push('type');
      if (b.questions !== undefined && normQ(b.questions) !== normQ(existing.questions)) changed.push('questions');
      if (b.rubric !== undefined && normR(b.rubric) !== normR(existing.rubric)) changed.push('rubric');
      if (changed.length) throw conflict(`Students have already submitted, so the ${changed.join(', ')} can no longer be changed. Create a new assignment instead.`);
      // Unchanged structural fields are dropped so we never rewrite question ids that answers refer to.
      delete b.questions;
      delete b.rubric;
    }
    const check = assignmentBaseSchema.superRefine(assignmentRefinements).safeParse({
      ...merged,
      questions: b.questions ?? existing.questions.map((q) => ({ type: q.type, prompt: q.prompt, options: q.options, pairs: q.pairs, correct: q.correct, marks: q.marks, negativeMarks: q.negativeMarks })),
      rubric: b.rubric ?? existing.rubric.map((c) => ({ title: c.title, description: c.description, maxMarks: c.maxMarks })),
    });
    if (!check.success) throw check.error;
    await this.validateRefs(before.offeringId, a.offering.assessmentSchemeId, b);
    const { questions: _q, rubric: _r, ...fields } = b;
    return this.db.transaction(async (tx) => {
      const [row] = Object.keys(fields).length ? await tx.update(assignments).set(fields).where(eq(assignments.id, id)).returning() : [before];
      await this.writeQuestionsAndRubric(tx, id, b);
      await this.audit.log({ actorId: u.id, action: 'assignment.updated', entityType: 'Assignment', entityId: id, before, after: b }, tx);
      return row;
    });
  }

  async setStatus(u: AuthUser, id: string, to: 'PUBLISHED' | 'CLOSED' | 'ARCHIVED') {
    const before = await this.load(id);
    const acc = await this.access.assertManage(u, before.offeringId);
    const allowed: Record<string, string[]> = { DRAFT: ['PUBLISHED', 'ARCHIVED'], PUBLISHED: ['CLOSED', 'ARCHIVED'], CLOSED: ['PUBLISHED', 'ARCHIVED'], ARCHIVED: [] };
    if (!allowed[before.status].includes(to)) throw badRequest(`Cannot move an assignment from ${before.status} to ${to}`);
    if (to === 'PUBLISHED' && before.status === 'DRAFT') {
      const { questions, rubric } = await this.questionsAndRubric(id);
      if (!before.allowFileUpload && !before.allowTextAnswer && !questions.length) throw badRequest('Add questions or allow a file/text answer before publishing');
      if (rubric.length && Math.abs(rubric.reduce((s, c) => s + c.maxMarks, 0) - before.maxMarks) > 1e-9) throw badRequest('Rubric criteria must add up to the maximum marks');
      if (acc.offering.status === 'ARCHIVED') throw badRequest('This course is archived');
    }
    const [row] = await this.db
      .update(assignments)
      .set({ status: to, publishedAt: to === 'PUBLISHED' ? before.publishedAt ?? new Date() : before.publishedAt })
      .where(eq(assignments.id, id))
      .returning();
    await this.audit.log({ actorId: u.id, action: `assignment.${to.toLowerCase()}`, entityType: 'Assignment', entityId: id, before: { status: before.status }, after: { status: to } });
    if (to === 'PUBLISHED' && before.status === 'DRAFT' && acc.offering.status === 'PUBLISHED') {
      await this.notifications.notify({
        userIds: await enrolledStudentIds(this.db, before.offeringId),
        type: 'assignment.published',
        title: `New assignment: ${before.title}`,
        body: `Due ${before.dueAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST · ${acc.offering.title}`,
        link: `/student/assignments/${id}`,
        email: true,
      });
    }
    return row;
  }

  async remove(u: AuthUser, id: string) {
    const before = await this.load(id);
    await this.access.assertManage(u, before.offeringId);
    const [{ n }] = await this.db.select({ n: count() }).from(submissions).where(eq(submissions.assignmentId, id));
    if (before.status !== 'DRAFT' || n) throw conflict('Only unpublished assignments without submissions can be deleted. Archive it instead.');
    await this.db.delete(assignments).where(eq(assignments.id, id));
    await this.audit.log({ actorId: u.id, action: 'assignment.deleted', entityType: 'Assignment', entityId: id, before });
    return { ok: true };
  }

  async listForOffering(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const staffView = a.canManage || a.isOverseer || a.isEvaluator;
    const rows = await this.db
      .select({
        a: assignments,
        unitTitle: units.title,
        submitted: sql<number>`(select count(*)::int from ${submissions} s where s.assignment_id = ${assignments.id} and s.attempt_count > 0)`,
        late: sql<number>`(select count(*)::int from ${submissions} s where s.assignment_id = ${assignments.id} and s.status = 'SUBMITTED_LATE')`,
        evaluated: sql<number>`(select count(*)::int from ${submissions} s where s.assignment_id = ${assignments.id} and s.status in ('EVALUATED','PUBLISHED'))`,
        published: sql<number>`(select count(*)::int from ${submissions} s where s.assignment_id = ${assignments.id} and s.status = 'PUBLISHED')`,
      })
      .from(assignments)
      .leftJoin(units, eq(units.id, assignments.unitId))
      .where(and(eq(assignments.offeringId, offeringId), staffView ? sql`true` : inArray(assignments.status, ['PUBLISHED', 'CLOSED'])))
      .orderBy(desc(assignments.dueAt));
    let mine = new Map<string, { status: string; finalMarks: number | null }>();
    if (a.isLearner && rows.length) {
      const subs = await this.db
        .select({ assignmentId: submissions.assignmentId, status: submissions.status, finalMarks: evaluations.finalMarks, evalStatus: evaluations.status })
        .from(submissions)
        .leftJoin(evaluations, and(eq(evaluations.submissionId, submissions.id), eq(evaluations.status, 'PUBLISHED')))
        .where(and(eq(submissions.studentId, u.id), inArray(submissions.assignmentId, rows.map((r) => r.a.id))))
        .orderBy(desc(evaluations.publishedAt));
      mine = new Map();
      for (const s of subs) if (!mine.has(s.assignmentId)) mine.set(s.assignmentId, { status: s.status, finalMarks: s.evalStatus === 'PUBLISHED' ? s.finalMarks : null });
    }
    const students = staffView ? (await enrolledStudentIds(this.db, offeringId)).length : 0;
    return rows.map((r) => ({
      id: r.a.id,
      title: r.a.title,
      kind: r.a.kind,
      status: r.a.status,
      unitTitle: r.unitTitle,
      startAt: r.a.startAt,
      dueAt: r.a.dueAt,
      closeAt: r.a.closeAt,
      maxMarks: r.a.maxMarks,
      isRequired: r.a.isRequired,
      latePolicy: r.a.latePolicy,
      ...(staffView ? { stats: { students, submitted: r.submitted, late: r.late, evaluated: r.evaluated, published: r.published, missing: Math.max(0, students - r.submitted) } } : {}),
      ...(a.isLearner ? { mySubmission: mine.get(r.a.id) ?? { status: 'NOT_STARTED', finalMarks: null } } : {}),
    }));
  }

  /** Detail view. Answer keys are only included for course staff who can manage the course. */
  async get(u: AuthUser, id: string) {
    const asg = await this.load(id);
    const a = await this.access.assertView(u, asg.offeringId);
    const staffView = a.canManage || a.isOverseer || a.isEvaluator;
    if (!staffView && !['PUBLISHED', 'CLOSED'].includes(asg.status)) throw notFound('Assignment');
    const { questions, rubric } = await this.questionsAndRubric(id);
    const [unit] = asg.unitId ? await this.db.select({ title: units.title }).from(units).where(eq(units.id, asg.unitId)) : [];
    const [component] = asg.assessmentComponentId ? await this.db.select().from(assessmentComponents).where(eq(assessmentComponents.id, asg.assessmentComponentId)) : [];
    return {
      ...asg,
      unitTitle: unit?.title ?? null,
      component: component ? { id: component.id, key: component.key, name: component.name } : null,
      offering: { id: a.offering.id, title: a.offering.title, courseCode: a.course.code, status: a.offering.status },
      questions: a.canManage ? questions : questions.map(AssignmentsService.publicQuestion),
      rubric,
      access: { canManage: a.canManage, canEvaluateAll: a.canEvaluateAll, isEvaluator: a.isEvaluator, isLearner: a.isLearner, isOverseer: a.isOverseer },
    };
  }

  /** Staff-wide list across all teaching courses (faculty "Assignments" page). */
  async listTeaching(u: AuthUser) {
    const ids = (await this.db.select({ id: courseStaff.offeringId }).from(courseStaff).where(eq(courseStaff.userId, u.id))).map((r) => r.id);
    if (!ids.length) return [];
    const out = [];
    for (const oid of [...new Set(ids)]) {
      const acc = await this.access.offering(u, oid);
      if (!acc.canManage && !acc.isEvaluator) continue;
      for (const r of await this.listForOffering(u, oid)) out.push({ ...r, offering: { id: oid, title: acc.offering.title, courseCode: acc.course.code } });
    }
    return out.sort((x, y) => +new Date(y.dueAt) - +new Date(x.dueAt));
  }

  ensureNotForbidden(cond: boolean, msg?: string) {
    if (!cond) throw forbidden(msg);
  }
}

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
