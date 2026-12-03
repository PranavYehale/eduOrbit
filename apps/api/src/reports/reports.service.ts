import { Inject, Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@eduorbit/shared';
import { and, count, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, SQL } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { assignments, auditLogs, courses, enrollments, materials, offerings, users } from '../db/schema';
import { AccessService } from '../common/access.service';
import type { AuthUser } from '../common/auth.types';
import { forbidden, likeTerm, offsetOf, page } from '../common/http';
import { myOfferingIds } from '../activities/communication.service';
import { CommunicationService } from '../activities/communication.service';
import { EvaluationsService } from '../assignments/evaluations.service';
import { SubmissionsService } from '../assignments/submissions.service';
import { ProgressService } from '../progress/progress.service';
import { toCsv } from '../users/csv';

const n = (v: unknown) => (v == null ? null : Number(v));

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly progress: ProgressService,
    private readonly comm: CommunicationService,
    private readonly subs: SubmissionsService,
    private readonly evals: EvaluationsService,
  ) {}

  private async currentSemester(institutionId: string) {
    const r = await this.db.execute<{ id: string; name: string; label: string }>(sql`select s.id, s.name, y.label from semesters s join academic_years y on y.id = s.academic_year_id where y.institution_id = ${institutionId} and s.is_current limit 1`);
    return r.rows[0] ?? null;
  }

  // ───────── Student ─────────
  async studentDashboard(u: AuthUser) {
    const { learning } = await myOfferingIds(this.db, u.id);
    const now = new Date();
    const in14 = new Date(Date.now() + 14 * 86_400_000);
    const prog = await this.progress.forStudent(u.id, learning);
    const courseRows = learning.length
      ? await this.db.select({ id: offerings.id, title: offerings.title, code: courses.code, imageFileId: offerings.imageFileId }).from(offerings).innerJoin(courses, eq(courses.id, offerings.courseId)).where(inArray(offerings.id, learning))
      : [];
    const deadlines = learning.length
      ? (
          await this.db.execute<{ id: string; title: string; due_at: Date; offering_id: string; offering_title: string; status: string | null; attempts: number | null; max_marks: string }>(sql`
            select a.id, a.title, a.due_at, a.offering_id, o.title as offering_title, s.status, s.attempt_count as attempts, a.max_marks
            from assignments a join course_offerings o on o.id = a.offering_id
            left join submissions s on s.assignment_id = a.id and s.student_id = ${u.id}
            where a.offering_id in (${sql.join(learning.map((x) => sql`${x}`), sql`, `)}) and a.status = 'PUBLISHED' and a.due_at >= ${new Date(Date.now() - 7 * 86_400_000)}
            order by a.due_at asc limit 50`)
        ).rows
      : [];
    const pending = deadlines.filter((d) => !d.attempts || d.status === 'RETURNED' || d.status === 'DRAFT');
    const results = await this.subs.myResults(u);
    const quizzes = learning.length
      ? (
          await this.db.execute<{ id: string; title: string; start_at: Date; end_at: Date; offering_title: string }>(sql`
            select q.id, q.title, q.start_at, q.end_at, o.title as offering_title from quizzes q join course_offerings o on o.id = q.offering_id
            where q.offering_id in (${sql.join(learning.map((x) => sql`${x}`), sql`, `)}) and q.status = 'PUBLISHED' and q.end_at >= ${now} and q.start_at <= ${in14}
            and not exists (select 1 from quiz_attempts qa where qa.quiz_id = q.id and qa.student_id = ${u.id} and qa.status <> 'IN_PROGRESS')
            order by q.start_at asc limit 10`)
        ).rows
      : [];
    const recentMaterials = learning.length
      ? await this.db
          .select({ id: materials.id, title: materials.title, kind: materials.kind, offeringId: materials.offeringId, offeringTitle: offerings.title, createdAt: materials.createdAt })
          .from(materials)
          .innerJoin(offerings, eq(offerings.id, materials.offeringId))
          .where(and(inArray(materials.offeringId, learning), isNull(materials.deletedAt), or(isNull(materials.releaseAt), lte(materials.releaseAt, now))))
          .orderBy(desc(materials.createdAt))
          .limit(5)
      : [];
    const all = [...prog.values()];
    const avg = results.length ? Math.round((results.reduce((s, r) => s + r.percent, 0) / results.length) * 10) / 10 : null;
    return {
      semester: await this.currentSemester(u.institutionId),
      cards: {
        activeCourses: learning.length,
        pendingAssignments: pending.filter((d) => new Date(d.due_at) >= now || true).length,
        upcomingAssessments: quizzes.length,
        completedActivities: all.reduce((s, p) => s + p.done, 0),
        totalActivities: all.reduce((s, p) => s + p.total, 0),
        publishedResults: results.length,
        averagePercent: avg,
      },
      courses: courseRows.map((c) => ({ ...c, progress: prog.get(c.id) })),
      deadlines: pending.slice(0, 8).map((d) => ({ id: d.id, title: d.title, dueAt: d.due_at, offeringId: d.offering_id, offeringTitle: d.offering_title, status: d.status ?? 'NOT_STARTED', overdue: new Date(d.due_at) < now, maxMarks: Number(d.max_marks) })),
      quizzes: quizzes.map((q) => ({ id: q.id, title: q.title, startAt: q.start_at, endAt: q.end_at, offeringTitle: q.offering_title })),
      recentResults: results.slice(0, 5),
      announcements: await this.comm.listAnnouncements(u, { limit: 5 }),
      sessions: (await this.comm.upcomingSessions(u)).slice(0, 5),
      recentMaterials,
    };
  }

  async myProgress(u: AuthUser) {
    const { learning } = await myOfferingIds(this.db, u.id);
    const prog = await this.progress.forStudent(u.id, learning);
    const rows = learning.length ? await this.db.select({ id: offerings.id, title: offerings.title, code: courses.code }).from(offerings).innerJoin(courses, eq(courses.id, offerings.courseId)).where(inArray(offerings.id, learning)) : [];
    return rows.map((r) => ({ ...r, progress: prog.get(r.id)! })).sort((a, b) => a.title.localeCompare(b.title));
  }

  // ───────── Faculty ─────────
  async facultyDashboard(u: AuthUser) {
    const { teaching } = await myOfferingIds(this.db, u.id);
    const rows = teaching.length
      ? (
          await this.db.execute<{ id: string; title: string; code: string; status: string; students: number; to_evaluate: number; assignments: number; roles: string[] }>(sql`
            select o.id, o.title, c.code, o.status,
              (select count(*)::int from enrollments e where e.offering_id = o.id and e.status = 'ACTIVE') as students,
              (select count(*)::int from submissions s join assignments a on a.id = s.assignment_id where a.offering_id = o.id and s.status in ('SUBMITTED','SUBMITTED_LATE','RESUBMITTED','UNDER_EVALUATION')) as to_evaluate,
              (select count(*)::int from assignments a where a.offering_id = o.id and a.status in ('PUBLISHED','CLOSED')) as assignments,
              (select array_agg(cs.role::text) from course_staff cs where cs.offering_id = o.id and cs.user_id = ${u.id}) as roles
            from course_offerings o join courses c on c.id = o.course_id
            where o.id in (${sql.join(teaching.map((x) => sql`${x}`), sql`, `)}) and o.status <> 'ARCHIVED'
            order by o.status, o.title`)
        ).rows
      : [];
    const upcoming = teaching.length
      ? await this.db
          .select({ id: assignments.id, title: assignments.title, dueAt: assignments.dueAt, offeringId: assignments.offeringId, offeringTitle: offerings.title })
          .from(assignments)
          .innerJoin(offerings, eq(offerings.id, assignments.offeringId))
          .where(and(inArray(assignments.offeringId, teaching), eq(assignments.status, 'PUBLISHED'), gte(assignments.dueAt, new Date())))
          .orderBy(assignments.dueAt)
          .limit(8)
      : [];
    const queue = await this.evals.myQueue(u);
    const moderation = await this.evals.moderationQueue(u);
    return {
      semester: await this.currentSemester(u.institutionId),
      cards: {
        courses: rows.length,
        students: rows.reduce((s, r) => s + r.students, 0),
        toEvaluate: rows.filter((r) => (r.roles ?? []).some((x) => x !== 'EVALUATOR')).reduce((s, r) => s + r.to_evaluate, 0) + queue.counts.pending,
        awaitingModeration: moderation.length,
      },
      courses: rows.map((r) => ({ id: r.id, title: r.title, code: r.code, status: r.status, students: r.students, toEvaluate: r.to_evaluate, assignments: r.assignments, roles: r.roles ?? [] })),
      upcoming,
      assignedToMe: queue.pending.slice(0, 10),
      moderation: moderation.slice(0, 10),
      announcements: await this.comm.listAnnouncements(u, { limit: 5 }),
      sessions: (await this.comm.upcomingSessions(u)).slice(0, 5),
    };
  }

  // ───────── Admin / HOD ─────────
  private scope(u: AuthUser, departmentId?: string) {
    const all = u.permissions.has(PERMISSIONS.REPORTS_INSTITUTION);
    if (!all && !u.permissions.has(PERMISSIONS.REPORTS_DEPARTMENT)) throw forbidden();
    const dept = all ? departmentId : u.departmentId ?? undefined;
    if (!all && !dept) throw forbidden('Your account is not linked to a department');
    return dept;
  }

  async adminDashboard(u: AuthUser, q: { semesterId?: string; departmentId?: string }) {
    const dept = this.scope(u, q.departmentId);
    const inst = u.institutionId;
    const sem = q.semesterId ?? (await this.currentSemester(inst))?.id ?? null;
    const offFilter = sql`c.institution_id = ${inst} ${dept ? sql`and c.department_id = ${dept}` : sql``} ${sem ? sql`and o.semester_id = ${sem}` : sql``}`;
    const one = async <T>(q2: ReturnType<typeof sql>) => (await this.db.execute<T & Record<string, unknown>>(q2)).rows[0] as T;
    const people = await one<{ students: number; faculty: number }>(sql`
      select (select count(distinct u.id)::int from users u join user_roles ur on ur.user_id = u.id join roles r on r.id = ur.role_id where u.institution_id = ${inst} and u.status = 'ACTIVE' and r.key = 'STUDENT' ${dept ? sql`and u.department_id = ${dept}` : sql``}) as students,
             (select count(distinct u.id)::int from users u join user_roles ur on ur.user_id = u.id join roles r on r.id = ur.role_id where u.institution_id = ${inst} and u.status = 'ACTIVE' and r.key in ('FACULTY','HOD') ${dept ? sql`and u.department_id = ${dept}` : sql``}) as faculty`);
    const course = await one<{ active: number; draft: number; enrollments: number; incomplete: number }>(sql`
      select count(*) filter (where o.status = 'PUBLISHED')::int as active,
             count(*) filter (where o.status = 'DRAFT')::int as draft,
             coalesce(sum((select count(*) from enrollments e where e.offering_id = o.id and e.status = 'ACTIVE')),0)::int as enrollments,
             count(*) filter (where o.status = 'PUBLISHED' and (o.assessment_scheme_id is null or not exists (select 1 from course_units u where u.offering_id = o.id) or not exists (select 1 from course_staff cs where cs.offering_id = o.id and cs.role = 'OWNER')))::int as incomplete
      from course_offerings o join courses c on c.id = o.course_id where ${offFilter}`);
    const work = await one<{ published_assignments: number; awaiting_evaluation: number; awaiting_moderation: number; ready_to_publish: number; missing: number }>(sql`
      select (select count(*)::int from assignments a join course_offerings o on o.id = a.offering_id join courses c on c.id = o.course_id where ${offFilter} and a.status in ('PUBLISHED','CLOSED')) as published_assignments,
             (select count(*)::int from submissions s join assignments a on a.id = s.assignment_id join course_offerings o on o.id = a.offering_id join courses c on c.id = o.course_id where ${offFilter} and s.status in ('SUBMITTED','SUBMITTED_LATE','RESUBMITTED','UNDER_EVALUATION')) as awaiting_evaluation,
             (select count(*)::int from evaluations e join submissions s on s.id = e.submission_id join assignments a on a.id = s.assignment_id join course_offerings o on o.id = a.offering_id join courses c on c.id = o.course_id where ${offFilter} and a.requires_moderation and e.status = 'SUBMITTED') as awaiting_moderation,
             (select count(*)::int from evaluations e join submissions s on s.id = e.submission_id join assignments a on a.id = s.assignment_id join course_offerings o on o.id = a.offering_id join courses c on c.id = o.course_id where ${offFilter} and ((a.requires_moderation and e.status = 'APPROVED') or (not a.requires_moderation and e.status = 'SUBMITTED'))) as ready_to_publish,
             (select count(*)::int from assignments a join course_offerings o on o.id = a.offering_id join courses c on c.id = o.course_id join enrollments en on en.offering_id = o.id and en.status = 'ACTIVE'
                where ${offFilter} and a.status in ('PUBLISHED','CLOSED') and a.due_at < now() and not exists (select 1 from submissions s where s.assignment_id = a.id and s.student_id = en.user_id and s.attempt_count > 0)) as missing`);
    const deptPerf = (
      await this.db.execute<{ id: string; code: string; name: string; offerings: number; avg_percent: string | null; submission_rate: string | null }>(sql`
        select d.id, d.code, d.name,
          count(distinct o.id)::int as offerings,
          round(avg(case when e.status = 'PUBLISHED' then e.final_marks / nullif(a.max_marks,0) * 100 end)::numeric, 1) as avg_percent,
          round((count(distinct s.id) filter (where s.attempt_count > 0))::numeric * 100 / nullif((select count(*) from assignments a2 join course_offerings o2 on o2.id = a2.offering_id join courses c2 on c2.id = o2.course_id join enrollments en on en.offering_id = o2.id and en.status='ACTIVE' where c2.department_id = d.id and a2.status in ('PUBLISHED','CLOSED') and a2.due_at < now() ${sem ? sql`and o2.semester_id = ${sem}` : sql``}),0), 1) as submission_rate
        from departments d
        left join courses c on c.department_id = d.id
        left join course_offerings o on o.course_id = c.id ${sem ? sql`and o.semester_id = ${sem}` : sql``}
        left join assignments a on a.offering_id = o.id
        left join submissions s on s.assignment_id = a.id
        left join evaluations e on e.submission_id = s.id
        where d.institution_id = ${inst} ${dept ? sql`and d.id = ${dept}` : sql``}
        group by d.id order by d.code`)
    ).rows.map((r) => ({ ...r, avg_percent: n(r.avg_percent), submission_rate: n(r.submission_rate) }));
    const offeringsTable = (
      await this.db.execute<{ id: string; title: string; code: string; status: string; dept: string; students: number; assignments: number; pending: number; has_scheme: boolean; has_units: boolean; owner: string | null }>(sql`
        select o.id, o.title, c.code, o.status, d.code as dept,
          (select count(*)::int from enrollments e where e.offering_id = o.id and e.status='ACTIVE') as students,
          (select count(*)::int from assignments a where a.offering_id = o.id and a.status in ('PUBLISHED','CLOSED')) as assignments,
          (select count(*)::int from submissions s join assignments a on a.id = s.assignment_id where a.offering_id = o.id and s.status in ('SUBMITTED','SUBMITTED_LATE','RESUBMITTED','UNDER_EVALUATION')) as pending,
          o.assessment_scheme_id is not null as has_scheme,
          exists (select 1 from course_units u where u.offering_id = o.id) as has_units,
          (select u.first_name || ' ' || u.last_name from course_staff cs join users u on u.id = cs.user_id where cs.offering_id = o.id and cs.role='OWNER' limit 1) as owner
        from course_offerings o join courses c on c.id = o.course_id join departments d on d.id = c.department_id
        where ${offFilter} and o.status <> 'ARCHIVED' order by d.code, c.code limit 200`)
    ).rows;
    return { semesterId: sem, departmentId: dept ?? null, cards: { ...people, ...course, ...work }, departments: deptPerf, offerings: offeringsTable };
  }

  // ───────── Course performance report ─────────
  async coursePerformance(u: AuthUser, offeringId: string) {
    const a = await this.access.offering(u, offeringId);
    if (!a.canManage && !a.isOverseer) throw forbidden();
    const rows = (
      await this.db.execute<{ id: string; title: string; max_marks: string; due_at: Date; students: number; submitted: number; late: number; published: number; avg_marks: string | null; min_marks: string | null; max_obtained: string | null; turnaround_h: string | null }>(sql`
        select a.id, a.title, a.max_marks, a.due_at,
          (select count(*)::int from enrollments e where e.offering_id = a.offering_id and e.status in ('ACTIVE','COMPLETED')) as students,
          (select count(*)::int from submissions s where s.assignment_id = a.id and s.attempt_count > 0) as submitted,
          (select count(*)::int from submissions s where s.assignment_id = a.id and exists (select 1 from submission_attempts t where t.submission_id = s.id and t.is_final and t.is_late)) as late,
          (select count(*)::int from evaluations e join submissions s on s.id = e.submission_id where s.assignment_id = a.id and e.status = 'PUBLISHED') as published,
          (select round(avg(e.final_marks)::numeric, 2) from evaluations e join submissions s on s.id = e.submission_id where s.assignment_id = a.id and e.status = 'PUBLISHED') as avg_marks,
          (select min(e.final_marks) from evaluations e join submissions s on s.id = e.submission_id where s.assignment_id = a.id and e.status = 'PUBLISHED') as min_marks,
          (select max(e.final_marks) from evaluations e join submissions s on s.id = e.submission_id where s.assignment_id = a.id and e.status = 'PUBLISHED') as max_obtained,
          (select round(avg(extract(epoch from (e.submitted_at - t.submitted_at)) / 3600)::numeric, 1) from evaluations e join submission_attempts t on t.id = e.attempt_id join submissions s on s.id = e.submission_id where s.assignment_id = a.id and e.submitted_at is not null) as turnaround_h
        from assignments a where a.offering_id = ${offeringId} and a.status in ('PUBLISHED','CLOSED') order by a.due_at`)
    ).rows;
    const dist = (
      await this.db.execute<{ bucket: number; n: number }>(sql`
        select least(9, floor(e.final_marks / nullif(a.max_marks,0) * 10))::int as bucket, count(*)::int as n
        from evaluations e join submissions s on s.id = e.submission_id join assignments a on a.id = s.assignment_id
        where a.offering_id = ${offeringId} and e.status = 'PUBLISHED' group by 1 order by 1`)
    ).rows;
    const roster = await this.db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, rollNo: users.rollNo }).from(enrollments).innerJoin(users, eq(users.id, enrollments.userId)).where(and(eq(enrollments.offeringId, offeringId), eq(enrollments.status, 'ACTIVE')));
    const atRisk: { studentId: string; name: string; rollNo: string | null; completion: number | null; avgPercent: number | null; missing: number }[] = [];
    for (const s of roster) {
      const p = await this.progress.one(s.id, offeringId);
      const perf = (
        await this.db.execute<{ avg: string | null; missing: number }>(sql`
          select round(avg(e.final_marks / nullif(a.max_marks,0) * 100)::numeric, 1) as avg,
            (select count(*)::int from assignments a2 where a2.offering_id = ${offeringId} and a2.status in ('PUBLISHED','CLOSED') and a2.due_at < now() and not exists (select 1 from submissions s2 where s2.assignment_id = a2.id and s2.student_id = ${s.id} and s2.attempt_count > 0)) as missing
          from evaluations e join submissions s on s.id = e.submission_id join assignments a on a.id = s.assignment_id
          where a.offering_id = ${offeringId} and s.student_id = ${s.id} and e.status = 'PUBLISHED'`)
      ).rows[0];
      const avg = n(perf.avg);
      if ((p.percent != null && p.percent < 50) || (avg != null && avg < 40) || perf.missing >= 2)
        atRisk.push({ studentId: s.id, name: `${s.firstName} ${s.lastName}`, rollNo: s.rollNo, completion: p.percent, avgPercent: avg, missing: perf.missing });
    }
    return {
      offering: { id: offeringId, title: a.offering.title },
      assignments: rows.map((r) => ({
        id: r.id, title: r.title, maxMarks: Number(r.max_marks), dueAt: r.due_at, students: r.students, submitted: r.submitted, late: r.late, missing: Math.max(0, r.students - r.submitted), published: r.published,
        submissionRate: r.students ? Math.round((r.submitted / r.students) * 1000) / 10 : null, avgMarks: n(r.avg_marks), minMarks: n(r.min_marks), maxObtained: n(r.max_obtained), turnaroundHours: n(r.turnaround_h),
      })),
      distribution: Array.from({ length: 10 }, (_, i) => ({ range: `${i * 10}–${i === 9 ? 100 : i * 10 + 9}%`, count: dist.find((d) => d.bucket === i)?.n ?? 0 })),
      atRisk,
      notes: 'Averages and distributions use published marks only. “At risk” = completion < 50%, average < 40%, or 2+ missing past-due submissions.',
    };
  }

  async coursePerformanceCsv(u: AuthUser, offeringId: string) {
    const r = await this.coursePerformance(u, offeringId);
    return toCsv(
      ['Assignment', 'Due', 'Max', 'Students', 'Submitted', 'Late', 'Missing', 'Published', 'Submission rate %', 'Average', 'Min', 'Max obtained', 'Avg turnaround (h)'],
      r.assignments.map((a) => [a.title, a.dueAt, a.maxMarks, a.students, a.submitted, a.late, a.missing, a.published, a.submissionRate, a.avgMarks, a.minMarks, a.maxObtained, a.turnaroundHours]),
    );
  }

  // ───────── Audit ─────────
  async auditLogs(u: AuthUser, q: { page: number; pageSize: number; q?: string; entityType?: string; actorId?: string; from?: Date; to?: Date }) {
    const conds: SQL[] = [sql`(${auditLogs.actorId} is null or exists (select 1 from ${users} x where x.id = ${auditLogs.actorId} and x.institution_id = ${u.institutionId}))`];
    if (q.entityType) conds.push(eq(auditLogs.entityType, q.entityType));
    if (q.actorId) conds.push(eq(auditLogs.actorId, q.actorId));
    if (q.q) conds.push(or(ilike(auditLogs.action, likeTerm(q.q)), ilike(auditLogs.entityId, likeTerm(q.q)))!);
    if (q.from) conds.push(gte(auditLogs.createdAt, q.from));
    if (q.to) conds.push(lte(auditLogs.createdAt, q.to));
    const where = and(...conds);
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ log: auditLogs, actorName: sql<string | null>`(select x.first_name || ' ' || x.last_name from ${users} x where x.id = ${auditLogs.actorId})`, actorEmail: sql<string | null>`(select x.email from ${users} x where x.id = ${auditLogs.actorId})` })
        .from(auditLogs)
        .where(where)
        .orderBy(desc(auditLogs.createdAt))
        .limit(q.pageSize)
        .offset(offsetOf(q)),
      this.db.select({ total: count() }).from(auditLogs).where(where),
    ]);
    return page(items.map((i) => ({ ...i.log, actorName: i.actorName, actorEmail: i.actorEmail })), total, q);
  }
}
