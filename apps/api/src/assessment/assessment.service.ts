import { Inject, Injectable } from '@nestjs/common';
import { assessmentSchemeSchema, CalcComponent, computeScheme, manualMarksSchema, PERMISSIONS, SchemeResult } from '@eduorbit/shared';
import { and, asc, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import {
  assessmentComponents,
  assessmentSchemes,
  assignments,
  enrollments,
  evaluations,
  internalMarksSnapshots,
  markEntries,
  offerings,
  quizAttempts,
  quizzes,
  semesters,
  submissionAttempts,
  submissions,
  users,
} from '../db/schema';
import { AccessService, OfferingAccess } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, conflict, forbidden, fullName, notFound } from '../common/http';
import { NotificationsService } from '../notifications/notifications.service';
import { toCsv } from '../users/csv';

type SchemeInput = z.infer<typeof assessmentSchemeSchema>;

interface Item {
  id: string;
  title: string;
  source: 'ASSIGNMENT' | 'QUIZ' | 'MANUAL';
  componentId: string | null;
  maximum: number;
  /** studentId → obtained (published only) */
  published: Map<string, number | null>;
  /** studentId → latest evaluated/draft marks & status (staff gradebook only) */
  working?: Map<string, { marks: number | null; status: string }>;
}

@Injectable()
export class AssessmentService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────── Schemes ─────────
  async listSchemes(u: AuthUser, includeInactive = false) {
    const rows = await this.db
      .select()
      .from(assessmentSchemes)
      .where(and(eq(assessmentSchemes.institutionId, u.institutionId), includeInactive ? sql`true` : eq(assessmentSchemes.isActive, true)))
      .orderBy(asc(assessmentSchemes.name), desc(assessmentSchemes.version));
    const comps = rows.length ? await this.db.select().from(assessmentComponents).where(inArray(assessmentComponents.schemeId, rows.map((r) => r.id))).orderBy(asc(assessmentComponents.position)) : [];
    const usage = rows.length
      ? await this.db.select({ id: offerings.assessmentSchemeId, n: sql<number>`count(*)::int` }).from(offerings).where(inArray(offerings.assessmentSchemeId, rows.map((r) => r.id))).groupBy(offerings.assessmentSchemeId)
      : [];
    return rows.map((r) => ({ ...r, components: comps.filter((c) => c.schemeId === r.id), usedBy: usage.find((x) => x.id === r.id)?.n ?? 0 }));
  }

  /** Creates a scheme. If a scheme with the same name exists, a new VERSION is created (old versions stay attached to historic offerings). */
  async createScheme(u: AuthUser, b: SchemeInput) {
    const [{ v }] = await this.db.select({ v: max(assessmentSchemes.version) }).from(assessmentSchemes).where(and(eq(assessmentSchemes.institutionId, u.institutionId), eq(assessmentSchemes.name, b.name)));
    return this.db.transaction(async (tx) => {
      const [scheme] = await tx
        .insert(assessmentSchemes)
        .values({ institutionId: u.institutionId, name: b.name, version: (v ?? 0) + 1, description: b.description, patternLabel: b.patternLabel, courseType: b.courseType ?? null, programId: b.programId, totalMarks: b.totalMarks, passingPercent: b.passingPercent ?? null, roundTo: b.roundTo, createdById: u.id })
        .returning();
      await tx.insert(assessmentComponents).values(b.components.map((c, i) => ({ schemeId: scheme.id, key: c.key, name: c.name, category: c.category, weight: c.weight, aggregation: c.aggregation, bestN: c.bestN ?? null, position: i + 1 })));
      if (v) await tx.update(assessmentSchemes).set({ isActive: false }).where(and(eq(assessmentSchemes.institutionId, u.institutionId), eq(assessmentSchemes.name, b.name), ne(assessmentSchemes.id, scheme.id)));
      await this.audit.log({ actorId: u.id, action: v ? 'assessment_scheme.versioned' : 'assessment_scheme.created', entityType: 'AssessmentScheme', entityId: scheme.id, after: b }, tx);
      return scheme;
    });
  }

  async setSchemeActive(u: AuthUser, id: string, isActive: boolean) {
    const [row] = await this.db.update(assessmentSchemes).set({ isActive }).where(and(eq(assessmentSchemes.id, id), eq(assessmentSchemes.institutionId, u.institutionId))).returning();
    if (!row) throw notFound('Assessment scheme');
    await this.audit.log({ actorId: u.id, action: 'assessment_scheme.active_changed', entityType: 'AssessmentScheme', entityId: id, after: { isActive } });
    return row;
  }

  // ───────── Data collection ─────────
  private async students(offeringId: string) {
    return this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo, registrationNo: users.registrationNo })
      .from(enrollments)
      .innerJoin(users, eq(users.id, enrollments.userId))
      .where(and(eq(enrollments.offeringId, offeringId), inArray(enrollments.status, ['ACTIVE', 'COMPLETED'])))
      .orderBy(sql`nullif(regexp_replace(${users.rollNo}, '\\D', '', 'g'), '')::int nulls last`, asc(users.lastName));
  }

  private async items(offeringId: string, withWorking: boolean): Promise<Item[]> {
    const items: Item[] = [];
    const asgs = await this.db.select().from(assignments).where(and(eq(assignments.offeringId, offeringId), inArray(assignments.status, ['PUBLISHED', 'CLOSED']))).orderBy(asc(assignments.dueAt));
    if (asgs.length) {
      // Evaluation of the latest final attempt per submission.
      const evs = await this.db
        .select({ assignmentId: submissions.assignmentId, studentId: submissions.studentId, status: evaluations.status, finalMarks: evaluations.finalMarks })
        .from(submissions)
        .innerJoin(evaluations, eq(evaluations.submissionId, submissions.id))
        .where(
          and(
            inArray(submissions.assignmentId, asgs.map((a) => a.id)),
            sql`${evaluations.attemptId} = (select t.id from ${submissionAttempts} t where t.submission_id = ${submissions.id} and t.is_final order by t.attempt_no desc limit 1)`,
          ),
        );
      // Published marks may belong to an earlier attempt if a resubmission is still being evaluated → use latest PUBLISHED evaluation.
      const pubs = await this.db
        .select({ assignmentId: submissions.assignmentId, studentId: submissions.studentId, finalMarks: evaluations.finalMarks, publishedAt: evaluations.publishedAt })
        .from(submissions)
        .innerJoin(evaluations, and(eq(evaluations.submissionId, submissions.id), eq(evaluations.status, 'PUBLISHED')))
        .where(inArray(submissions.assignmentId, asgs.map((a) => a.id)))
        .orderBy(desc(evaluations.publishedAt));
      for (const a of asgs) {
        const published = new Map<string, number | null>();
        for (const p of pubs) if (p.assignmentId === a.id && !published.has(p.studentId)) published.set(p.studentId, p.finalMarks);
        const working = new Map<string, { marks: number | null; status: string }>();
        if (withWorking) for (const e of evs) if (e.assignmentId === a.id) working.set(e.studentId, { marks: e.finalMarks, status: e.status });
        items.push({ id: a.id, title: a.title, source: 'ASSIGNMENT', componentId: a.assessmentComponentId, maximum: a.maxMarks, published, working: withWorking ? working : undefined });
      }
    }
    const qz = await this.db.select().from(quizzes).where(and(eq(quizzes.offeringId, offeringId), inArray(quizzes.status, ['PUBLISHED', 'CLOSED']))).orderBy(asc(quizzes.startAt));
    for (const q of qz) {
      const atts = await this.db
        .select({ studentId: quizAttempts.studentId, score: sql<number>`max(${quizAttempts.score})::float`, maxScore: sql<number>`max(${quizAttempts.maxScore})::float` })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.quizId, q.id), ne(quizAttempts.status, 'IN_PROGRESS')))
        .groupBy(quizAttempts.studentId);
      const released = q.showResultsImmediately || !!q.resultsReleasedAt;
      const published = new Map<string, number | null>();
      const working = new Map<string, { marks: number | null; status: string }>();
      let maximum = 0;
      for (const at of atts) {
        maximum = Math.max(maximum, at.maxScore);
        if (released) published.set(at.studentId, at.score);
        working.set(at.studentId, { marks: at.score, status: released ? 'PUBLISHED' : 'SUBMITTED' });
      }
      if (!maximum) {
        const [{ m }] = await this.db.execute<{ m: number }>(sql`select coalesce(sum(marks),0)::float as m from quiz_questions where quiz_id = ${q.id}`).then((r) => r.rows);
        maximum = m;
      }
      items.push({ id: q.id, title: q.title, source: 'QUIZ', componentId: q.assessmentComponentId, maximum, published, working: withWorking ? working : undefined });
    }
    const manual = await this.db.select().from(markEntries).where(eq(markEntries.offeringId, offeringId)).orderBy(asc(markEntries.createdAt));
    const groups = new Map<string, typeof manual>();
    for (const m of manual) groups.set(`${m.componentId}::${m.itemTitle}`, [...(groups.get(`${m.componentId}::${m.itemTitle}`) ?? []), m]);
    for (const [key, list] of groups) {
      const published = new Map<string, number | null>();
      const working = new Map<string, { marks: number | null; status: string }>();
      for (const m of list) {
        if (m.status === 'PUBLISHED') published.set(m.studentId, m.obtained);
        working.set(m.studentId, { marks: m.obtained, status: m.status });
      }
      items.push({ id: key, title: list[0].itemTitle, source: 'MANUAL', componentId: list[0].componentId, maximum: list[0].maximum, published, working: withWorking ? working : undefined });
    }
    return items;
  }

  private async scheme(offering: { assessmentSchemeId: string | null }) {
    if (!offering.assessmentSchemeId) return null;
    const [s] = await this.db.select().from(assessmentSchemes).where(eq(assessmentSchemes.id, offering.assessmentSchemeId));
    const comps = await this.db.select().from(assessmentComponents).where(eq(assessmentComponents.schemeId, s.id)).orderBy(asc(assessmentComponents.position));
    return { ...s, components: comps };
  }

  private compute(scheme: NonNullable<Awaited<ReturnType<AssessmentService['scheme']>>>, items: Item[], studentId: string): SchemeResult {
    const comps: CalcComponent[] = scheme.components.map((c) => ({
      id: c.id,
      key: c.key,
      name: c.name,
      weight: c.weight,
      aggregation: c.aggregation,
      bestN: c.bestN,
      items: items.filter((i) => i.componentId === c.id).map((i) => ({ id: i.id, title: i.title, maximum: i.maximum, obtained: i.published.get(studentId) ?? null })),
    }));
    return computeScheme(comps, { totalMarks: scheme.totalMarks, passingPercent: scheme.passingPercent, roundTo: scheme.roundTo });
  }

  private canSeeAll(a: OfferingAccess) {
    return a.canManage || a.isOverseer;
  }

  // ───────── Gradebook ─────────
  async gradebook(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    if (!this.canSeeAll(a)) throw forbidden('Only course staff can view the gradebook');
    const [studs, items, scheme] = await Promise.all([this.students(offeringId), this.items(offeringId, true), this.scheme(a.offering)]);
    return {
      offering: { id: a.offering.id, title: a.offering.title },
      columns: items.map((i) => ({ id: i.id, title: i.title, source: i.source, maximum: i.maximum, componentId: i.componentId, componentKey: scheme?.components.find((c) => c.id === i.componentId)?.key ?? null })),
      rows: studs.map((s) => ({
        student: { ...s, name: fullName(s) },
        cells: Object.fromEntries(items.map((i) => [i.id, { published: i.published.get(s.id) ?? null, working: i.working?.get(s.id) ?? null }])),
        internal: scheme ? this.compute(scheme, items, s.id) : null,
      })),
      scheme: scheme ? { id: scheme.id, name: scheme.name, version: scheme.version, totalMarks: scheme.totalMarks, components: scheme.components } : null,
      stats: items.map((i) => {
        const vals = [...i.published.values()].filter((v): v is number => v != null);
        const avg = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
        return { id: i.id, publishedCount: vals.length, average: avg == null ? null : Math.round(avg * 100) / 100, max: vals.length ? Math.max(...vals) : null, min: vals.length ? Math.min(...vals) : null };
      }),
    };
  }

  // ───────── Internal marks ─────────
  async internalMarks(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const scheme = await this.scheme(a.offering);
    if (!scheme) throw badRequest('This course has no assessment scheme. The course owner can choose one in course settings.');
    const items = await this.items(offeringId, false);
    const [sem] = await this.db.select().from(semesters).where(eq(semesters.id, a.offering.semesterId));
    const snaps = await this.db.select().from(internalMarksSnapshots).where(eq(internalMarksSnapshots.offeringId, offeringId));
    if (!this.canSeeAll(a)) {
      if (!a.isLearner) throw forbidden();
      const snap = snaps.find((s) => s.studentId === u.id);
      return {
        scheme: { name: scheme.name, version: scheme.version, totalMarks: scheme.totalMarks, passingPercent: scheme.passingPercent, components: scheme.components },
        mine: snap ? { finalized: true, total: snap.total, totalMarks: snap.totalMarks, breakdown: snap.breakdown, finalizedAt: snap.finalizedAt, approved: !!snap.approvedAt } : { finalized: false, ...this.compute(scheme, items, u.id) },
        note: snap ? 'Finalised internal marks.' : 'Provisional: calculated from marks published so far. May change until finalised.',
      };
    }
    const studs = await this.students(offeringId);
    return {
      scheme: { id: scheme.id, name: scheme.name, version: scheme.version, totalMarks: scheme.totalMarks, passingPercent: scheme.passingPercent, roundTo: scheme.roundTo, components: scheme.components },
      items: items.map((i) => ({ id: i.id, title: i.title, source: i.source, componentId: i.componentId, maximum: i.maximum })),
      unmappedItems: items.filter((i) => !i.componentId).map((i) => ({ id: i.id, title: i.title, source: i.source })),
      locked: !!sem.marksLockedAt,
      finalizedAt: snaps[0]?.finalizedAt ?? null,
      approvedAt: snaps.find((s) => s.approvedAt)?.approvedAt ?? null,
      rows: studs.map((s) => {
        const snap = snaps.find((x) => x.studentId === s.id);
        return { student: { ...s, name: fullName(s) }, computed: this.compute(scheme, items, s.id), snapshot: snap ? { total: snap.total, finalizedAt: snap.finalizedAt, approvedAt: snap.approvedAt } : null };
      }),
      access: { canFinalize: a.canAdminister, canApprove: u.permissions.has(PERMISSIONS.MARKS_APPROVE) && (a.isOverseer || a.isAdmin), canEnter: a.canManage },
    };
  }

  private async assertUnlocked(a: OfferingAccess) {
    const [s] = await this.db.select().from(semesters).where(eq(semesters.id, a.offering.semesterId));
    if (s.marksLockedAt) throw conflict('Marks for this semester are locked. An administrator must unlock them first.');
  }

  async finalize(u: AuthUser, offeringId: string) {
    const a = await this.access.assertAdminister(u, offeringId);
    await this.assertUnlocked(a);
    const scheme = await this.scheme(a.offering);
    if (!scheme) throw badRequest('Choose an assessment scheme for this course first');
    const [items, studs] = await Promise.all([this.items(offeringId, false), this.students(offeringId)]);
    await this.db.transaction(async (tx) => {
      await tx.delete(internalMarksSnapshots).where(eq(internalMarksSnapshots.offeringId, offeringId));
      if (studs.length)
        await tx.insert(internalMarksSnapshots).values(
          studs.map((s) => {
            const r = this.compute(scheme, items, s.id);
            return { offeringId, studentId: s.id, schemeId: scheme.id, calcVersion: r.calcVersion, breakdown: r as unknown as object, total: r.total, totalMarks: r.totalMarks, finalizedById: u.id };
          }),
        );
      await this.audit.log({ actorId: u.id, action: 'internal_marks.finalized', entityType: 'CourseOffering', entityId: offeringId, after: { students: studs.length, schemeId: scheme.id, version: scheme.version } }, tx);
    });
    return { finalized: studs.length };
  }

  async approve(u: AuthUser, offeringId: string) {
    const a = await this.access.offering(u, offeringId);
    if (!(u.permissions.has(PERMISSIONS.MARKS_APPROVE) && (a.isOverseer || a.isAdmin))) throw forbidden('Only the HOD or an administrator can approve internal marks');
    await this.assertUnlocked(a);
    const res = await this.db.update(internalMarksSnapshots).set({ approvedById: u.id, approvedAt: new Date() }).where(eq(internalMarksSnapshots.offeringId, offeringId)).returning({ id: internalMarksSnapshots.id });
    if (!res.length) throw badRequest('Internal marks have not been finalised yet');
    await this.audit.log({ actorId: u.id, action: 'internal_marks.approved', entityType: 'CourseOffering', entityId: offeringId, after: { count: res.length } });
    return { approved: res.length };
  }

  // ───────── Manual mark entry ─────────
  async listManual(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    if (!this.canSeeAll(a)) throw forbidden();
    return this.db.select().from(markEntries).where(eq(markEntries.offeringId, offeringId)).orderBy(asc(markEntries.itemTitle));
  }

  async saveManual(u: AuthUser, offeringId: string, b: z.infer<typeof manualMarksSchema>) {
    const a = await this.access.assertManage(u, offeringId);
    await this.assertUnlocked(a);
    const scheme = await this.scheme(a.offering);
    if (!scheme?.components.some((c) => c.id === b.componentId)) throw badRequest('Component is not part of this course’s scheme');
    const enrolled = new Set((await this.students(offeringId)).map((s) => s.id));
    const errs: Record<string, string> = {};
    b.entries.forEach((e, i) => {
      if (!enrolled.has(e.studentId)) errs[`entries.${i}.studentId`] = 'Student is not enrolled';
      if (e.obtained != null && e.obtained > b.maximum) errs[`entries.${i}.obtained`] = `Maximum is ${b.maximum}`;
    });
    if (Object.keys(errs).length) throw badRequest('Please correct the highlighted marks', errs);
    await this.db.transaction(async (tx) => {
      for (const e of b.entries) {
        const [prev] = await tx.select().from(markEntries).where(and(eq(markEntries.offeringId, offeringId), eq(markEntries.componentId, b.componentId), eq(markEntries.studentId, e.studentId), eq(markEntries.itemTitle, b.title)));
        if (prev) {
          if (prev.obtained !== e.obtained || prev.maximum !== b.maximum)
            await tx.update(markEntries).set({ obtained: e.obtained, maximum: b.maximum, enteredById: u.id }).where(eq(markEntries.id, prev.id));
        } else await tx.insert(markEntries).values({ offeringId, componentId: b.componentId, studentId: e.studentId, itemTitle: b.title, obtained: e.obtained, maximum: b.maximum, status: 'DRAFT', enteredById: u.id });
      }
      await this.audit.log({ actorId: u.id, action: 'marks.manual_saved', entityType: 'CourseOffering', entityId: offeringId, after: { componentId: b.componentId, title: b.title, count: b.entries.length } }, tx);
    });
    return { saved: b.entries.length };
  }

  async publishManual(u: AuthUser, offeringId: string, b: { componentId: string; title: string }) {
    const a = await this.access.assertManage(u, offeringId);
    await this.assertUnlocked(a);
    const res = await this.db
      .update(markEntries)
      .set({ status: 'PUBLISHED' })
      .where(and(eq(markEntries.offeringId, offeringId), eq(markEntries.componentId, b.componentId), eq(markEntries.itemTitle, b.title)))
      .returning({ studentId: markEntries.studentId });
    if (!res.length) throw notFound('Mark entries');
    await this.audit.log({ actorId: u.id, action: 'marks.manual_published', entityType: 'CourseOffering', entityId: offeringId, after: b });
    await this.notifications.notify({ userIds: res.map((r) => r.studentId), type: 'marks.published', title: `Marks published: ${b.title}`, body: a.offering.title, link: `/student/courses/${offeringId}/results` });
    return { published: res.length };
  }

  // ───────── Exports ─────────
  async exportInternal(u: AuthUser, offeringId: string, format: 'csv' | 'xlsx') {
    const data = await this.internalMarks(u, offeringId);
    if (!('rows' in data) || !data.rows) throw forbidden();
    const dataRows = data.rows;
    const comps = data.scheme.components;
    const header = ['Roll No', 'Registration No', 'Student', ...comps.map((c) => `${c.name} (/${c.weight})`), `Total (/${data.scheme.totalMarks})`, 'Percent', 'Result', 'Finalised'];
    const rows = dataRows.map((r) => [
      r.student.rollNo ?? '',
      r.student.registrationNo ?? '',
      r.student.name ?? '',
      ...comps.map((c) => Math.round((r.computed.components.find((x) => x.componentId === c.id)?.contribution ?? 0) * 100) / 100),
      r.snapshot ? r.snapshot.total : r.computed.total,
      r.computed.percent,
      r.computed.passed == null ? '' : r.computed.passed ? 'Pass' : 'Below passing',
      r.snapshot ? 'Yes' : 'Provisional',
    ]);
    const [o] = await this.db.select({ title: offerings.title }).from(offerings).where(eq(offerings.id, offeringId));
    await this.audit.log({ actorId: u.id, action: 'export.internal_marks', entityType: 'CourseOffering', entityId: offeringId, after: { format } });
    const base = `${o.title.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 50)}_internal_marks`;
    if (format === 'csv') return { filename: `${base}.csv`, contentType: 'text/csv; charset=utf-8', body: Buffer.from('﻿' + toCsv(header, rows)) };
    const wb = new ExcelJS.Workbook();
    wb.creator = 'EduOrbit';
    const ws = wb.addWorksheet('Internal marks');
    ws.addRow([`${o.title} — ${data.scheme.name} v${data.scheme.version}`]).font = { bold: true, size: 13 };
    ws.addRow([`Generated ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · ${data.finalizedAt ? 'Finalised' : 'Provisional'}`]);
    ws.addRow([]);
    const h = ws.addRow(header);
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3730A3' } }));
    for (const r of rows) ws.addRow(r.map((v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v)));
    ws.columns.forEach((c, i) => (c.width = i === 2 ? 28 : 16));
    ws.addRow([]);
    ws.addRow(['Calculation: each component = (aggregated obtained ÷ maximum) × component weight. Only published marks are included.']);
    return { filename: `${base}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
}
