import { Inject, Injectable } from '@nestjs/common';
import { courseSchema, offeringSchema, PERMISSIONS, updateOfferingSchema } from '@eduorbit/shared';
import { and, asc, count, desc, eq, ilike, inArray, ne, or, SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import {
  academicYears,
  assessmentSchemes,
  assignmentQuestions,
  assignments,
  courseReviews,
  courseStaff,
  courses,
  departments,
  enrollments,
  materials,
  offerings,
  roles,
  rubricCriteria,
  semesters,
  units,
  userRoles,
  users,
  files,
} from '../db/schema';
import { AccessService, OfferingAccess } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { friendlyCode } from '../common/crypto';
import { badRequest, conflict, forbidden, fullName, likeTerm, notFound, offsetOf, page } from '../common/http';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgressService } from '../progress/progress.service';

type CourseInput = z.infer<typeof courseSchema>;
type OfferingInput = z.infer<typeof offeringSchema>;
type OfferingUpdate = z.infer<typeof updateOfferingSchema>;
const toDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

@Injectable()
export class CoursesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly progress: ProgressService,
  ) {}

  // ───────────── Course definitions ─────────────
  async listCourses(u: AuthUser, q: { q?: string; departmentId?: string; page: number; pageSize: number }) {
    const conds: SQL[] = [eq(courses.institutionId, u.institutionId)];
    if (q.departmentId) conds.push(eq(courses.departmentId, q.departmentId));
    if (q.q) conds.push(or(ilike(courses.title, likeTerm(q.q)), ilike(courses.code, likeTerm(q.q)))!);
    const where = and(...conds);
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ c: courses, dept: departments.code, offeringCount: sql<number>`(select count(*)::int from ${offerings} o where o.course_id = ${courses.id})` })
        .from(courses)
        .innerJoin(departments, eq(departments.id, courses.departmentId))
        .where(where)
        .orderBy(asc(courses.code))
        .limit(q.pageSize)
        .offset(offsetOf(q)),
      this.db.select({ total: count() }).from(courses).where(where),
    ]);
    return page(items.map((r) => ({ ...r.c, department: r.dept, offeringCount: r.offeringCount })), total, q);
  }

  async createCourse(u: AuthUser, b: CourseInput) {
    const [d] = await this.db.select().from(departments).where(and(eq(departments.id, b.departmentId), eq(departments.institutionId, u.institutionId)));
    if (!d) throw badRequest('Unknown department', { departmentId: 'Unknown department' });
    const [row] = await this.db.insert(courses).values({ ...b, code: b.code.toUpperCase(), institutionId: u.institutionId }).returning();
    await this.audit.log({ actorId: u.id, action: 'course.created', entityType: 'Course', entityId: row.id, after: row });
    return row;
  }

  async updateCourse(u: AuthUser, id: string, b: CourseInput) {
    const [before] = await this.db.select().from(courses).where(and(eq(courses.id, id), eq(courses.institutionId, u.institutionId)));
    if (!before) throw notFound('Course');
    const [row] = await this.db.update(courses).set({ ...b, code: b.code.toUpperCase() }).where(eq(courses.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: 'course.updated', entityType: 'Course', entityId: id, before, after: row });
    return row;
  }

  // ───────────── Offerings ─────────────
  private baseOfferingSelect() {
    return this.db
      .select({
        o: offerings,
        courseCode: courses.code,
        courseTitle: courses.title,
        courseType: courses.courseType,
        credits: courses.credits,
        departmentId: courses.departmentId,
        departmentCode: departments.code,
        semesterName: semesters.name,
        semesterNumber: semesters.number,
        semesterIsCurrent: semesters.isCurrent,
        marksLockedAt: semesters.marksLockedAt,
        academicYear: academicYears.label,
        studentCount: sql<number>`(select count(*)::int from ${enrollments} e where e.offering_id = ${offerings.id} and e.status in ('ACTIVE','COMPLETED'))`,
        pendingCount: sql<number>`(select count(*)::int from ${enrollments} e where e.offering_id = ${offerings.id} and e.status = 'PENDING')`,
        rating: sql<number | null>`(select round(avg(r.rating)::numeric, 1)::float from ${courseReviews} r where r.offering_id = ${offerings.id} and r.status = 'VISIBLE')`,
        ratingCount: sql<number>`(select count(*)::int from ${courseReviews} r where r.offering_id = ${offerings.id} and r.status = 'VISIBLE')`,
      })
      .from(offerings)
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .innerJoin(departments, eq(departments.id, courses.departmentId))
      .innerJoin(semesters, eq(semesters.id, offerings.semesterId))
      .innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId));
  }

  private shapeOffering(r: Awaited<ReturnType<CoursesService['baseOfferingSelect']>>[number], opts: { hideJoinCode?: boolean } = {}) {
    const { joinCode, joinCodeExpiresAt, ...o } = r.o;
    return {
      ...o,
      ...(opts.hideJoinCode ? {} : { joinCode, joinCodeExpiresAt }),
      course: { code: r.courseCode, title: r.courseTitle, type: r.courseType, credits: r.credits, departmentId: r.departmentId, departmentCode: r.departmentCode },
      semester: { name: r.semesterName, number: r.semesterNumber, isCurrent: r.semesterIsCurrent, academicYear: r.academicYear, marksLocked: !!r.marksLockedAt },
      studentCount: r.studentCount,
      pendingCount: r.pendingCount,
      rating: r.rating,
      ratingCount: r.ratingCount,
    };
  }

  private async staffNames(offeringIds: string[]) {
    const map = new Map<string, { id: string; userId: string; name: string; email: string; role: string }[]>();
    if (!offeringIds.length) return map;
    const rows = await this.db
      .select({ id: courseStaff.id, offeringId: courseStaff.offeringId, role: courseStaff.role, userId: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email })
      .from(courseStaff)
      .innerJoin(users, eq(users.id, courseStaff.userId))
      .where(inArray(courseStaff.offeringId, offeringIds))
      .orderBy(asc(courseStaff.role), asc(users.firstName));
    for (const r of rows) map.set(r.offeringId, [...(map.get(r.offeringId) ?? []), { id: r.id, userId: r.userId, name: fullName(r)!, email: r.email, role: r.role }]);
    return map;
  }

  async listOfferings(
    u: AuthUser,
    q: { scope: 'learning' | 'teaching' | 'all'; status?: string; semesterId?: string; departmentId?: string; q?: string; page: number; pageSize: number },
  ) {
    const conds: SQL[] = [eq(courses.institutionId, u.institutionId)];
    if (q.scope === 'learning') {
      conds.push(sql`exists (select 1 from ${enrollments} e where e.offering_id = ${offerings.id} and e.user_id = ${u.id} and e.status in ('ACTIVE','COMPLETED','PENDING'))`);
      conds.push(ne(offerings.status, 'DRAFT'));
    } else if (q.scope === 'teaching') {
      conds.push(sql`exists (select 1 from ${courseStaff} s where s.offering_id = ${offerings.id} and s.user_id = ${u.id})`);
    } else {
      const all = u.permissions.has(PERMISSIONS.COURSES_MANAGE_ALL) || u.permissions.has(PERMISSIONS.REPORTS_INSTITUTION);
      if (!all) {
        if (!u.permissions.has(PERMISSIONS.COURSES_READ_ALL) || !u.departmentId) throw forbidden();
        conds.push(eq(courses.departmentId, u.departmentId));
      }
    }
    if (q.status) conds.push(eq(offerings.status, q.status as 'PUBLISHED'));
    else if (q.scope !== 'learning') conds.push(ne(offerings.status, 'ARCHIVED'));
    if (q.semesterId) conds.push(eq(offerings.semesterId, q.semesterId));
    if (q.departmentId) conds.push(eq(courses.departmentId, q.departmentId));
    if (q.q) conds.push(or(ilike(offerings.title, likeTerm(q.q)), ilike(courses.code, likeTerm(q.q)), ilike(courses.title, likeTerm(q.q)))!);
    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      this.baseOfferingSelect().where(where).orderBy(desc(semesters.isCurrent), desc(offerings.createdAt)).limit(q.pageSize).offset(offsetOf(q)),
      this.db.select({ total: count() }).from(offerings).innerJoin(courses, eq(courses.id, offerings.courseId)).where(where),
    ]);
    const ids = rows.map((r) => r.o.id);
    const staff = await this.staffNames(ids);
    let progress = new Map<string, unknown>();
    let enrollStatus = new Map<string, string>();
    if (q.scope === 'learning') {
      progress = await this.progress.forStudent(u.id, ids);
      const es = ids.length ? await this.db.select({ o: enrollments.offeringId, s: enrollments.status }).from(enrollments).where(and(eq(enrollments.userId, u.id), inArray(enrollments.offeringId, ids))) : [];
      enrollStatus = new Map(es.map((e) => [e.o, e.s]));
    }
    return page(
      rows.map((r) => ({
        ...this.shapeOffering(r, { hideJoinCode: q.scope === 'learning' }),
        instructors: (staff.get(r.o.id) ?? []).filter((s) => s.role !== 'EVALUATOR').map((s) => ({ name: s.name, role: s.role })),
        ...(q.scope === 'learning' ? { progress: progress.get(r.o.id), enrollmentStatus: enrollStatus.get(r.o.id) } : {}),
      })),
      total,
      q,
    );
  }

  async catalog(u: AuthUser, q: { q?: string; departmentId?: string; programId?: string; semesterNumber?: number; page: number; pageSize: number }) {
    const conds: SQL[] = [eq(courses.institutionId, u.institutionId), eq(offerings.status, 'PUBLISHED'), eq(offerings.listedInCatalog, true)];
    if (q.departmentId) conds.push(eq(courses.departmentId, q.departmentId));
    if (q.programId) conds.push(eq(offerings.programId, q.programId));
    if (q.semesterNumber) conds.push(eq(semesters.number, q.semesterNumber));
    if (q.q) conds.push(or(ilike(offerings.title, likeTerm(q.q)), ilike(courses.code, likeTerm(q.q)), ilike(courses.title, likeTerm(q.q)))!);
    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      this.baseOfferingSelect().where(where).orderBy(asc(courses.code)).limit(q.pageSize).offset(offsetOf(q)),
      this.db.select({ total: count() }).from(offerings).innerJoin(courses, eq(courses.id, offerings.courseId)).innerJoin(semesters, eq(semesters.id, offerings.semesterId)).where(where),
    ]);
    const ids = rows.map((r) => r.o.id);
    const es = ids.length ? await this.db.select({ o: enrollments.offeringId, s: enrollments.status }).from(enrollments).where(and(eq(enrollments.userId, u.id), inArray(enrollments.offeringId, ids))) : [];
    const em = new Map(es.map((e) => [e.o, e.s]));
    const staff = await this.staffNames(ids);
    return page(
      rows.map((r) => ({
        ...this.shapeOffering(r, { hideJoinCode: true }),
        instructors: (staff.get(r.o.id) ?? []).filter((s) => s.role !== 'EVALUATOR').map((s) => ({ name: s.name, role: s.role })),
        enrollmentStatus: em.get(r.o.id) ?? null,
        isFull: r.o.capacity != null && r.studentCount >= r.o.capacity,
      })),
      total,
      q,
    );
  }

  permissionsFor(a: OfferingAccess) {
    return {
      canView: a.canView,
      canManage: a.canManage,
      canAdminister: a.canAdminister,
      canEvaluateAll: a.canEvaluateAll,
      isEvaluator: a.isEvaluator,
      isLearner: a.isLearner,
      isOverseer: a.isOverseer,
      staffRoles: a.staffRoles,
      enrollmentStatus: a.enrollmentStatus,
    };
  }

  async getOffering(u: AuthUser, id: string) {
    const a = await this.access.offering(u, id);
    // Catalog-listed published courses expose an overview to any student in the institution.
    const catalogPreview = !a.canView && a.offering.status === 'PUBLISHED' && a.offering.listedInCatalog;
    if (!a.canView && !catalogPreview) throw a.enrollmentStatus || a.staffRoles.length ? forbidden() : notFound('Course');
    const [r] = await this.baseOfferingSelect().where(eq(offerings.id, id));
    const staff = (await this.staffNames([id])).get(id) ?? [];
    const progress = a.isLearner ? await this.progress.one(u.id, id) : null;
    let scheme = null;
    if (r.o.assessmentSchemeId) [scheme] = await this.db.select({ id: assessmentSchemes.id, name: assessmentSchemes.name, version: assessmentSchemes.version, totalMarks: assessmentSchemes.totalMarks }).from(assessmentSchemes).where(eq(assessmentSchemes.id, r.o.assessmentSchemeId));
    if (a.isLearner) await this.db.update(enrollments).set({ lastAccessAt: new Date() }).where(and(eq(enrollments.offeringId, id), eq(enrollments.userId, u.id)));
    return {
      ...this.shapeOffering(r, { hideJoinCode: !a.canAdminister }),
      staff: staff.map((s) => ({ ...s, email: a.canManage || a.isOverseer ? s.email : undefined })),
      progress,
      scheme,
      access: this.permissionsFor(a),
      preview: catalogPreview,
    };
  }

  private async validateOfferingRefs(u: AuthUser, b: Partial<OfferingInput>) {
    if (b.courseId) {
      const [c] = await this.db.select().from(courses).where(and(eq(courses.id, b.courseId), eq(courses.institutionId, u.institutionId)));
      if (!c) throw badRequest('Unknown course', { courseId: 'Unknown course' });
    }
    if (b.semesterId) {
      const [s] = await this.db.select({ id: semesters.id }).from(semesters).innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId)).where(and(eq(semesters.id, b.semesterId), eq(academicYears.institutionId, u.institutionId)));
      if (!s) throw badRequest('Unknown semester', { semesterId: 'Unknown semester' });
    }
    if (b.assessmentSchemeId) {
      const [s] = await this.db.select().from(assessmentSchemes).where(and(eq(assessmentSchemes.id, b.assessmentSchemeId), eq(assessmentSchemes.institutionId, u.institutionId)));
      if (!s) throw badRequest('Unknown assessment scheme', { assessmentSchemeId: 'Unknown scheme' });
    }
    if (b.startDate && b.endDate && b.endDate < b.startDate) throw badRequest('End date must be after start date', { endDate: 'End date must be after start date' });
  }

  async createOffering(u: AuthUser, b: OfferingInput) {
    await this.validateOfferingRefs(u, b);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(offerings)
        .values({ ...b, startDate: toDate(b.startDate), endDate: toDate(b.endDate), createdById: u.id })
        .returning();
      await tx.insert(courseStaff).values({ offeringId: row.id, userId: u.id, role: 'OWNER' });
      await this.audit.log({ actorId: u.id, action: 'offering.created', entityType: 'CourseOffering', entityId: row.id, after: row }, tx);
      return row;
    });
  }

  async updateOffering(u: AuthUser, id: string, b: OfferingUpdate) {
    const a = await this.access.assertAdminister(u, id);
    await this.validateOfferingRefs(u, b);
    if (b.assessmentSchemeId !== undefined && b.assessmentSchemeId !== a.offering.assessmentSchemeId) {
      const [{ n }] = await this.db.select({ n: count() }).from(assignments).where(and(eq(assignments.offeringId, id), sql`${assignments.assessmentComponentId} is not null`));
      if (n) throw conflict('Assignments are already linked to the current scheme’s components. Unlink them before changing the scheme.');
    }
    const patch: Record<string, unknown> = { ...b };
    if ('startDate' in b) patch.startDate = toDate(b.startDate);
    if ('endDate' in b) patch.endDate = toDate(b.endDate);
    const [row] = await this.db.update(offerings).set(patch).where(eq(offerings.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: 'offering.updated', entityType: 'CourseOffering', entityId: id, before: a.offering, after: row });
    return row;
  }

  async setImage(u: AuthUser, id: string, fileId: string | null) {
    await this.access.assertManage(u, id);
    if (fileId) {
      const [f] = await this.db.select().from(files).where(and(eq(files.id, fileId), eq(files.ownerId, u.id)));
      if (!f || !f.mimeType.startsWith('image/')) throw badRequest('Upload an image file');
      await this.db.update(files).set({ attachedAt: new Date() }).where(eq(files.id, fileId));
    }
    await this.db.update(offerings).set({ imageFileId: fileId }).where(eq(offerings.id, id));
    return { ok: true };
  }

  async setStatus(u: AuthUser, id: string, status: 'PUBLISHED' | 'ARCHIVED' | 'DRAFT') {
    const a = await this.access.assertAdminister(u, id);
    const from = a.offering.status;
    if (from === status) return a.offering;
    if (status === 'DRAFT' && from !== 'PUBLISHED') throw badRequest('Only a published course can be unpublished');
    if (status === 'DRAFT') {
      const [{ n }] = await this.db.select({ n: count() }).from(enrollments).where(and(eq(enrollments.offeringId, id), eq(enrollments.status, 'ACTIVE')));
      if (n) throw conflict('Students are enrolled. Archive the course instead of unpublishing it.');
    }
    const now = new Date();
    const [row] = await this.db
      .update(offerings)
      .set({ status, publishedAt: status === 'PUBLISHED' ? a.offering.publishedAt ?? now : a.offering.publishedAt, archivedAt: status === 'ARCHIVED' ? now : null })
      .where(eq(offerings.id, id))
      .returning();
    await this.audit.log({ actorId: u.id, action: `offering.${status.toLowerCase()}`, entityType: 'CourseOffering', entityId: id, before: { status: from }, after: { status } });
    return row;
  }

  /** Copies structure (units, materials, assignments as drafts) into a new offering for another semester. Shifts dates by the semester start difference. */
  async clone(u: AuthUser, id: string, b: { semesterId: string; title: string }) {
    const a = await this.access.assertAdminister(u, id);
    await this.validateOfferingRefs(u, { semesterId: b.semesterId });
    const [[fromSem], [toSem]] = await Promise.all([
      this.db.select().from(semesters).where(eq(semesters.id, a.offering.semesterId)),
      this.db.select().from(semesters).where(eq(semesters.id, b.semesterId)),
    ]);
    const shiftMs = new Date(toSem.startDate).getTime() - new Date(fromSem.startDate).getTime();
    const shift = (d: Date | null) => (d ? new Date(d.getTime() + shiftMs) : null);
    return this.db.transaction(async (tx) => {
      const { id: _i, createdAt: _c, updatedAt: _u, joinCode: _j, joinCodeExpiresAt: _je, publishedAt: _p, archivedAt: _a, ...rest } = a.offering;
      const [copy] = await tx
        .insert(offerings)
        .values({ ...rest, semesterId: b.semesterId, title: b.title, status: 'DRAFT', createdById: u.id, startDate: null, endDate: null })
        .returning();
      await tx.insert(courseStaff).values({ offeringId: copy.id, userId: u.id, role: 'OWNER' }).onConflictDoNothing();
      const unitMap = new Map<string, string>();
      for (const un of await tx.select().from(units).where(eq(units.offeringId, id)).orderBy(asc(units.position))) {
        const [nu] = await tx.insert(units).values({ offeringId: copy.id, title: un.title, description: un.description, position: un.position, releaseAt: shift(un.releaseAt) }).returning();
        unitMap.set(un.id, nu.id);
      }
      for (const m of await tx.select().from(materials).where(and(eq(materials.offeringId, id), sql`${materials.deletedAt} is null`))) {
        const { id: _mid, createdAt: _mc, updatedAt: _mu, ...mr } = m;
        await tx.insert(materials).values({ ...mr, offeringId: copy.id, unitId: m.unitId ? unitMap.get(m.unitId) ?? null : null, releaseAt: shift(m.releaseAt), createdById: u.id });
      }
      for (const asg of await tx.select().from(assignments).where(eq(assignments.offeringId, id))) {
        const { id: aid, createdAt: _ac, updatedAt: _au, publishedAt: _ap, ...ar } = asg;
        const [na] = await tx
          .insert(assignments)
          .values({ ...ar, offeringId: copy.id, unitId: asg.unitId ? unitMap.get(asg.unitId) ?? null : null, status: 'DRAFT', startAt: shift(asg.startAt), dueAt: shift(asg.dueAt)!, closeAt: shift(asg.closeAt), defaultEvaluatorId: null, assessmentComponentId: copy.assessmentSchemeId ? asg.assessmentComponentId : null, createdById: u.id })
          .returning();
        const qs = await tx.select().from(assignmentQuestions).where(eq(assignmentQuestions.assignmentId, aid));
        if (qs.length) await tx.insert(assignmentQuestions).values(qs.map(({ id: _q, assignmentId: _x, ...q }) => ({ ...q, assignmentId: na.id })));
        const rc = await tx.select().from(rubricCriteria).where(eq(rubricCriteria.assignmentId, aid));
        if (rc.length) await tx.insert(rubricCriteria).values(rc.map(({ id: _r, assignmentId: _x, ...c }) => ({ ...c, assignmentId: na.id })));
      }
      await this.audit.log({ actorId: u.id, action: 'offering.cloned', entityType: 'CourseOffering', entityId: copy.id, after: { from: id, semesterId: b.semesterId } }, tx);
      return copy;
    });
  }

  // ───────────── Staff ─────────────
  async listStaff(u: AuthUser, id: string) {
    await this.access.assertView(u, id);
    return (await this.staffNames([id])).get(id) ?? [];
  }

  async addStaff(u: AuthUser, id: string, b: { userId: string; role: 'OWNER' | 'INSTRUCTOR' | 'EVALUATOR' }) {
    const a = await this.access.assertAdminister(u, id);
    const [target] = await this.db.select().from(users).where(and(eq(users.id, b.userId), eq(users.institutionId, a.course.institutionId), eq(users.status, 'ACTIVE')));
    if (!target) throw badRequest('Unknown or inactive user');
    const keys = (await this.db.select({ key: roles.key }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, b.userId))).map((r) => r.key);
    const eligible = b.role === 'EVALUATOR' ? keys.some((k) => ['FACULTY', 'EVALUATOR', 'HOD', 'COLLEGE_ADMIN'].includes(k)) : keys.some((k) => ['FACULTY', 'HOD', 'COLLEGE_ADMIN'].includes(k));
    if (!eligible) throw badRequest(b.role === 'EVALUATOR' ? 'Only faculty or evaluator accounts can be evaluators' : 'Only faculty accounts can be owners or instructors');
    const [row] = await this.db.insert(courseStaff).values({ offeringId: id, userId: b.userId, role: b.role }).onConflictDoNothing().returning();
    if (row) {
      await this.audit.log({ actorId: u.id, action: 'offering.staff_added', entityType: 'CourseOffering', entityId: id, after: { userId: b.userId, role: b.role } });
      await this.notifications.notify({ userIds: [b.userId], type: 'staff.assigned', title: `You were added as ${b.role.toLowerCase()} of ${a.offering.title}`, link: b.role === 'EVALUATOR' ? '/evaluator/dashboard' : `/faculty/courses/${id}` });
    }
    return (await this.staffNames([id])).get(id) ?? [];
  }

  async removeStaff(u: AuthUser, id: string, staffId: string) {
    await this.access.assertAdminister(u, id);
    const [s] = await this.db.select().from(courseStaff).where(and(eq(courseStaff.id, staffId), eq(courseStaff.offeringId, id)));
    if (!s) throw notFound('Staff assignment');
    if (s.role === 'OWNER') {
      const [{ n }] = await this.db.select({ n: count() }).from(courseStaff).where(and(eq(courseStaff.offeringId, id), eq(courseStaff.role, 'OWNER')));
      if (n <= 1) throw badRequest('A course must keep at least one owner');
    }
    await this.db.delete(courseStaff).where(eq(courseStaff.id, staffId));
    await this.audit.log({ actorId: u.id, action: 'offering.staff_removed', entityType: 'CourseOffering', entityId: id, before: s });
    return { ok: true };
  }

  // ───────────── Join codes & enrollment ─────────────
  async regenerateJoinCode(u: AuthUser, id: string, days: number) {
    await this.access.assertAdminister(u, id);
    for (let i = 0; i < 5; i++) {
      const code = friendlyCode(8);
      try {
        const expires = new Date(Date.now() + days * 86_400_000);
        await this.db.update(offerings).set({ joinCode: code, joinCodeExpiresAt: expires }).where(eq(offerings.id, id));
        await this.audit.log({ actorId: u.id, action: 'offering.join_code_generated', entityType: 'CourseOffering', entityId: id, after: { expiresAt: expires } });
        return { joinCode: code, joinCodeExpiresAt: expires };
      } catch (e) {
        if ((e as { code?: string; cause?: { code?: string } }).cause?.code !== '23505' && (e as { code?: string }).code !== '23505') throw e;
      }
    }
    throw conflict('Could not generate a unique code, please retry');
  }

  async revokeJoinCode(u: AuthUser, id: string) {
    await this.access.assertAdminister(u, id);
    await this.db.update(offerings).set({ joinCode: null, joinCodeExpiresAt: null }).where(eq(offerings.id, id));
    await this.audit.log({ actorId: u.id, action: 'offering.join_code_revoked', entityType: 'CourseOffering', entityId: id });
    return { ok: true };
  }

  private async capacityCheck(o: typeof offerings.$inferSelect) {
    if (o.capacity == null) return;
    const [{ n }] = await this.db.select({ n: count() }).from(enrollments).where(and(eq(enrollments.offeringId, o.id), inArray(enrollments.status, ['ACTIVE', 'APPROVED'])));
    if (n >= o.capacity) throw conflict('This course is full');
  }

  async joinByCode(u: AuthUser, code: string) {
    if (!u.permissions.has(PERMISSIONS.LEARN)) throw forbidden('Only student accounts can join courses with a class code');
    const [row] = await this.db
      .select({ o: offerings, inst: courses.institutionId })
      .from(offerings)
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .where(eq(offerings.joinCode, code))
      .limit(1);
    if (!row || row.inst !== u.institutionId || row.o.status !== 'PUBLISHED') throw badRequest('That class code is not valid', { code: 'Invalid class code' });
    if (row.o.joinCodeExpiresAt && row.o.joinCodeExpiresAt < new Date()) throw badRequest('That class code has expired. Ask your teacher for a new one.', { code: 'Code expired' });
    return this.enroll(u, row.o, 'CODE');
  }

  async requestEnrollment(u: AuthUser, id: string) {
    if (!u.permissions.has(PERMISSIONS.LEARN)) throw forbidden('Only student accounts can enroll');
    const a = await this.access.offering(u, id);
    if (a.offering.status !== 'PUBLISHED' || !a.offering.listedInCatalog) throw notFound('Course');
    if (a.offering.enrollmentMode === 'CODE_ONLY') throw badRequest('This course requires a class code from your teacher');
    if (a.offering.enrollmentMode === 'ADMIN_ONLY') throw badRequest('Enrollment in this course is managed by the college');
    return this.enroll(u, a.offering, a.offering.enrollmentMode === 'OPEN' ? 'OPEN' : 'REQUEST');
  }

  private async enroll(u: AuthUser, o: typeof offerings.$inferSelect, source: 'CODE' | 'OPEN' | 'REQUEST') {
    const [existing] = await this.db.select().from(enrollments).where(and(eq(enrollments.offeringId, o.id), eq(enrollments.userId, u.id)));
    if (existing && ['ACTIVE', 'COMPLETED'].includes(existing.status)) return { status: existing.status, offeringId: o.id, alreadyEnrolled: true };
    if (existing?.status === 'PENDING' && source === 'REQUEST') return { status: 'PENDING', offeringId: o.id, alreadyEnrolled: true };
    if (existing?.status === 'REJECTED' && source !== 'CODE') throw badRequest('Your enrollment request was declined. Contact the course owner.');
    const status = source === 'REQUEST' ? ('PENDING' as const) : ('ACTIVE' as const);
    if (status === 'ACTIVE') await this.capacityCheck(o);
    const [row] = existing
      ? await this.db.update(enrollments).set({ status, source, decidedAt: null, decidedById: null }).where(eq(enrollments.id, existing.id)).returning()
      : await this.db.insert(enrollments).values({ offeringId: o.id, userId: u.id, status, source }).returning();
    await this.audit.log({ actorId: u.id, action: `enrollment.${status === 'ACTIVE' ? 'joined' : 'requested'}`, entityType: 'Enrollment', entityId: row.id, after: { offeringId: o.id, source } });
    if (status === 'PENDING') {
      const owners = await this.db.select({ id: courseStaff.userId }).from(courseStaff).where(and(eq(courseStaff.offeringId, o.id), eq(courseStaff.role, 'OWNER')));
      await this.notifications.notify({ userIds: owners.map((x) => x.id), type: 'enrollment.requested', title: `New enrollment request for ${o.title}`, link: `/faculty/courses/${o.id}/students` });
    }
    return { status, offeringId: o.id, alreadyEnrolled: false };
  }

  async cancelRequest(u: AuthUser, id: string) {
    const [e] = await this.db.select().from(enrollments).where(and(eq(enrollments.offeringId, id), eq(enrollments.userId, u.id)));
    if (!e || e.status !== 'PENDING') throw badRequest('There is no pending request to cancel');
    await this.db.update(enrollments).set({ status: 'WITHDRAWN', decidedAt: new Date(), decidedById: u.id }).where(eq(enrollments.id, e.id));
    await this.audit.log({ actorId: u.id, action: 'enrollment.request_cancelled', entityType: 'Enrollment', entityId: e.id });
    return { ok: true };
  }

  async roster(u: AuthUser, id: string, q: { status?: string; q?: string; page: number; pageSize: number }) {
    const a = await this.access.offering(u, id);
    if (!a.canManage && !a.isOverseer && !a.isEvaluator) throw a.canView ? forbidden() : notFound('Course');
    const conds: SQL[] = [eq(enrollments.offeringId, id)];
    if (q.status) conds.push(eq(enrollments.status, q.status as 'ACTIVE'));
    if (q.q) conds.push(or(ilike(users.firstName, likeTerm(q.q)), ilike(users.lastName, likeTerm(q.q)), ilike(users.rollNo, likeTerm(q.q)), ilike(users.registrationNo, likeTerm(q.q)), ilike(users.email, likeTerm(q.q)))!);
    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ e: enrollments, u: { id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, rollNo: users.rollNo, registrationNo: users.registrationNo } })
        .from(enrollments)
        .innerJoin(users, eq(users.id, enrollments.userId))
        .where(where)
        .orderBy(sql`nullif(regexp_replace(${users.rollNo}, '\\D', '', 'g'), '')::int nulls last`, asc(users.lastName))
        .limit(q.pageSize)
        .offset(offsetOf(q)),
      this.db.select({ total: count() }).from(enrollments).innerJoin(users, eq(users.id, enrollments.userId)).where(where),
    ]);
    const progress = a.canManage || a.isOverseer ? await this.progressFor(rows.map((r) => r.u.id), id) : new Map();
    return page(
      rows.map((r) => ({
        enrollmentId: r.e.id,
        status: r.e.status,
        source: r.e.source,
        enrolledAt: r.e.createdAt,
        lastAccessAt: r.e.lastAccessAt,
        student: { ...r.u, name: fullName(r.u), email: a.canManage || a.isOverseer ? r.u.email : undefined },
        progress: progress.get(r.u.id)?.percent ?? null,
      })),
      total,
      q,
    );
  }

  private async progressFor(userIds: string[], offeringId: string) {
    const out = new Map<string, { percent: number | null }>();
    for (const uid of userIds) out.set(uid, await this.progress.one(uid, offeringId));
    return out;
  }

  async enrollStudents(u: AuthUser, id: string, identifiers: string[]) {
    const a = await this.access.offering(u, id);
    if (!a.canAdminister && !u.permissions.has(PERMISSIONS.ENROLLMENTS_MANAGE_ALL)) throw forbidden('Only the course owner or an administrator can enroll students');
    const results: { identifier: string; result: 'enrolled' | 'already_enrolled' | 'not_found' | 'not_a_student' }[] = [];
    const studentRole = await this.db.select().from(roles).where(eq(roles.key, 'STUDENT'));
    for (const raw of [...new Set(identifiers.map((s) => s.trim()).filter(Boolean))]) {
      const [target] = await this.db
        .select()
        .from(users)
        .where(and(eq(users.institutionId, a.course.institutionId), eq(users.status, 'ACTIVE'), or(eq(sql`lower(${users.email})`, raw.toLowerCase()), eq(users.registrationNo, raw), eq(users.rollNo, raw))))
        .limit(1);
      if (!target) {
        results.push({ identifier: raw, result: 'not_found' });
        continue;
      }
      const isStudent = await this.db.select().from(userRoles).where(and(eq(userRoles.userId, target.id), eq(userRoles.roleId, studentRole[0].id)));
      if (!isStudent.length) {
        results.push({ identifier: raw, result: 'not_a_student' });
        continue;
      }
      const [ex] = await this.db.select().from(enrollments).where(and(eq(enrollments.offeringId, id), eq(enrollments.userId, target.id)));
      if (ex && ex.status === 'ACTIVE') {
        results.push({ identifier: raw, result: 'already_enrolled' });
        continue;
      }
      if (ex) await this.db.update(enrollments).set({ status: 'ACTIVE', source: 'ADMIN', decidedById: u.id, decidedAt: new Date() }).where(eq(enrollments.id, ex.id));
      else await this.db.insert(enrollments).values({ offeringId: id, userId: target.id, status: 'ACTIVE', source: 'ADMIN', decidedById: u.id, decidedAt: new Date() });
      results.push({ identifier: raw, result: 'enrolled' });
      await this.notifications.notify({ userIds: [target.id], type: 'enrollment.added', title: `You were enrolled in ${a.offering.title}`, link: `/student/courses/${id}` });
    }
    await this.audit.log({ actorId: u.id, action: 'enrollment.bulk_added', entityType: 'CourseOffering', entityId: id, after: { enrolled: results.filter((r) => r.result === 'enrolled').length } });
    return { results };
  }

  async decideEnrollment(u: AuthUser, id: string, enrollmentId: string, status: 'ACTIVE' | 'REJECTED' | 'WITHDRAWN' | 'COMPLETED') {
    const a = await this.access.offering(u, id);
    if (!a.canAdminister && !u.permissions.has(PERMISSIONS.ENROLLMENTS_MANAGE_ALL)) throw forbidden('Only the course owner or an administrator can change enrollments');
    const [e] = await this.db.select().from(enrollments).where(and(eq(enrollments.id, enrollmentId), eq(enrollments.offeringId, id)));
    if (!e) throw notFound('Enrollment');
    const allowed: Record<string, string[]> = {
      PENDING: ['ACTIVE', 'REJECTED'],
      APPROVED: ['ACTIVE', 'WITHDRAWN'],
      ACTIVE: ['WITHDRAWN', 'COMPLETED'],
      COMPLETED: ['ACTIVE'],
      WITHDRAWN: ['ACTIVE'],
      REJECTED: ['ACTIVE'],
    };
    if (!allowed[e.status]?.includes(status)) throw badRequest(`Cannot change enrollment from ${e.status} to ${status}`);
    if (status === 'ACTIVE' && e.status !== 'COMPLETED') await this.capacityCheck(a.offering);
    const [row] = await this.db.update(enrollments).set({ status, decidedById: u.id, decidedAt: new Date() }).where(eq(enrollments.id, enrollmentId)).returning();
    await this.audit.log({ actorId: u.id, action: 'enrollment.status_changed', entityType: 'Enrollment', entityId: enrollmentId, before: { status: e.status }, after: { status } });
    await this.notifications.notify({
      userIds: [e.userId],
      type: 'enrollment.updated',
      title: status === 'ACTIVE' ? `Your enrollment in ${a.offering.title} was approved` : `Your enrollment in ${a.offering.title} is now ${status.toLowerCase()}`,
      link: status === 'ACTIVE' ? `/student/courses/${id}` : '/student/courses',
    });
    return row;
  }
}
