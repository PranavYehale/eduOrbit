import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { academicYears, batches, departments, divisions, institutions, programs, semesters, users, courses, offerings } from '../db/schema';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { conflict, notFound } from '../common/http';

const toDate = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class AcademicService {
  constructor(@Inject(DB) private readonly db: Db, private readonly audit: AuditService) {}

  async institution(u: AuthUser) {
    const [i] = await this.db.select().from(institutions).where(eq(institutions.id, u.institutionId));
    return i;
  }
  async updateInstitution(u: AuthUser, b: { name: string; timezone: string }) {
    const before = await this.institution(u);
    const [row] = await this.db.update(institutions).set(b).where(eq(institutions.id, u.institutionId)).returning();
    await this.audit.log({ actorId: u.id, action: 'institution.updated', entityType: 'Institution', entityId: row.id, before, after: row });
    return row;
  }

  /** Full academic tree for pickers & admin screens. */
  async structure(u: AuthUser) {
    const inst = u.institutionId;
    const [deps, progs, divs, bats, years, sems] = await Promise.all([
      this.db.select().from(departments).where(eq(departments.institutionId, inst)).orderBy(asc(departments.name)),
      this.db.select({ p: programs }).from(programs).innerJoin(departments, eq(departments.id, programs.departmentId)).where(eq(departments.institutionId, inst)).orderBy(asc(programs.name)),
      this.db.select({ d: divisions }).from(divisions).innerJoin(programs, eq(programs.id, divisions.programId)).innerJoin(departments, eq(departments.id, programs.departmentId)).where(eq(departments.institutionId, inst)).orderBy(asc(divisions.yearOfStudy), asc(divisions.name)),
      this.db.select({ b: batches }).from(batches).innerJoin(divisions, eq(divisions.id, batches.divisionId)).innerJoin(programs, eq(programs.id, divisions.programId)).innerJoin(departments, eq(departments.id, programs.departmentId)).where(eq(departments.institutionId, inst)).orderBy(asc(batches.name)),
      this.db.select().from(academicYears).where(eq(academicYears.institutionId, inst)).orderBy(desc(academicYears.startDate)),
      this.db.select({ s: semesters }).from(semesters).innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId)).where(eq(academicYears.institutionId, inst)).orderBy(desc(academicYears.startDate), asc(semesters.number)),
    ]);
    return {
      departments: deps,
      programs: progs.map((r) => r.p),
      divisions: divs.map((r) => r.d),
      batches: bats.map((r) => r.b),
      academicYears: years,
      semesters: sems.map((r) => r.s),
    };
  }

  // ── Departments ──
  async createDepartment(u: AuthUser, b: { name: string; code: string }) {
    const [row] = await this.db.insert(departments).values({ ...b, code: b.code.toUpperCase(), institutionId: u.institutionId }).returning();
    await this.audit.log({ actorId: u.id, action: 'department.created', entityType: 'Department', entityId: row.id, after: row });
    return row;
  }
  async updateDepartment(u: AuthUser, id: string, b: { name: string; code: string }) {
    const [row] = await this.db.update(departments).set({ ...b, code: b.code.toUpperCase() }).where(and(eq(departments.id, id), eq(departments.institutionId, u.institutionId))).returning();
    if (!row) throw notFound('Department');
    await this.audit.log({ actorId: u.id, action: 'department.updated', entityType: 'Department', entityId: id, after: row });
    return row;
  }
  async deleteDepartment(u: AuthUser, id: string) {
    const dep = await this.ownDepartment(u, id);
    const [{ n }] = await this.db.select({ n: count() }).from(programs).where(eq(programs.departmentId, id));
    const [{ c }] = await this.db.select({ c: count() }).from(courses).where(eq(courses.departmentId, id));
    if (n || c) throw conflict('Remove this department’s programs and courses first');
    await this.db.delete(departments).where(eq(departments.id, id));
    await this.audit.log({ actorId: u.id, action: 'department.deleted', entityType: 'Department', entityId: id, before: dep });
  }
  private async ownDepartment(u: AuthUser, id: string) {
    const [d] = await this.db.select().from(departments).where(and(eq(departments.id, id), eq(departments.institutionId, u.institutionId)));
    if (!d) throw notFound('Department');
    return d;
  }

  // ── Programs ──
  async createProgram(u: AuthUser, b: { departmentId: string; name: string; code: string; durationYears: number }) {
    await this.ownDepartment(u, b.departmentId);
    const [row] = await this.db.insert(programs).values({ ...b, code: b.code.toUpperCase() }).returning();
    await this.audit.log({ actorId: u.id, action: 'program.created', entityType: 'Program', entityId: row.id, after: row });
    return row;
  }
  async updateProgram(u: AuthUser, id: string, b: { departmentId: string; name: string; code: string; durationYears: number }) {
    await this.ownProgram(u, id);
    await this.ownDepartment(u, b.departmentId);
    const [row] = await this.db.update(programs).set({ ...b, code: b.code.toUpperCase() }).where(eq(programs.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: 'program.updated', entityType: 'Program', entityId: id, after: row });
    return row;
  }
  async ownProgram(u: AuthUser, id: string) {
    const [r] = await this.db.select({ p: programs }).from(programs).innerJoin(departments, eq(departments.id, programs.departmentId)).where(and(eq(programs.id, id), eq(departments.institutionId, u.institutionId)));
    if (!r) throw notFound('Program');
    return r.p;
  }

  // ── Academic years & semesters ──
  async createYear(u: AuthUser, b: { label: string; startDate: Date; endDate: Date; isCurrent: boolean }) {
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.institutionId, u.institutionId));
      const [row] = await tx.insert(academicYears).values({ institutionId: u.institutionId, label: b.label, startDate: toDate(b.startDate), endDate: toDate(b.endDate), isCurrent: b.isCurrent }).returning();
      await this.audit.log({ actorId: u.id, action: 'academic_year.created', entityType: 'AcademicYear', entityId: row.id, after: row }, tx);
      return row;
    });
  }
  async updateYear(u: AuthUser, id: string, b: { label: string; startDate: Date; endDate: Date; isCurrent: boolean }) {
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await tx.update(academicYears).set({ isCurrent: false }).where(and(eq(academicYears.institutionId, u.institutionId), ne(academicYears.id, id)));
      const [row] = await tx
        .update(academicYears)
        .set({ label: b.label, startDate: toDate(b.startDate), endDate: toDate(b.endDate), isCurrent: b.isCurrent })
        .where(and(eq(academicYears.id, id), eq(academicYears.institutionId, u.institutionId)))
        .returning();
      if (!row) throw notFound('Academic year');
      await this.audit.log({ actorId: u.id, action: 'academic_year.updated', entityType: 'AcademicYear', entityId: id, after: row }, tx);
      return row;
    });
  }
  async ownYear(u: AuthUser, id: string) {
    const [y] = await this.db.select().from(academicYears).where(and(eq(academicYears.id, id), eq(academicYears.institutionId, u.institutionId)));
    if (!y) throw notFound('Academic year');
    return y;
  }
  async createSemester(u: AuthUser, b: { academicYearId: string; number: number; name: string; startDate: Date; endDate: Date; isCurrent: boolean }) {
    await this.ownYear(u, b.academicYearId);
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await this.clearCurrentSemester(tx, u.institutionId);
      const [row] = await tx.insert(semesters).values({ ...b, startDate: toDate(b.startDate), endDate: toDate(b.endDate) }).returning();
      await this.audit.log({ actorId: u.id, action: 'semester.created', entityType: 'Semester', entityId: row.id, after: row }, tx);
      return row;
    });
  }
  async updateSemester(u: AuthUser, id: string, b: { academicYearId: string; number: number; name: string; startDate: Date; endDate: Date; isCurrent: boolean }) {
    await this.ownSemester(u, id);
    await this.ownYear(u, b.academicYearId);
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await this.clearCurrentSemester(tx, u.institutionId);
      const [row] = await tx.update(semesters).set({ ...b, startDate: toDate(b.startDate), endDate: toDate(b.endDate) }).where(eq(semesters.id, id)).returning();
      await this.audit.log({ actorId: u.id, action: 'semester.updated', entityType: 'Semester', entityId: id, after: row }, tx);
      return row;
    });
  }
  private async clearCurrentSemester(tx: Parameters<Parameters<Db['transaction']>[0]>[0], inst: string) {
    const ids = (await tx.select({ id: semesters.id }).from(semesters).innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId)).where(eq(academicYears.institutionId, inst))).map((r) => r.id);
    if (ids.length) await tx.update(semesters).set({ isCurrent: false }).where(inArray(semesters.id, ids));
  }
  async ownSemester(u: AuthUser, id: string) {
    const [r] = await this.db.select({ s: semesters }).from(semesters).innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId)).where(and(eq(semesters.id, id), eq(academicYears.institutionId, u.institutionId)));
    if (!r) throw notFound('Semester');
    return r.s;
  }
  /** Lock / unlock internal marks for every offering in the semester. */
  async setMarksLock(u: AuthUser, id: string, locked: boolean, reason?: string | null) {
    const before = await this.ownSemester(u, id);
    const [row] = await this.db.update(semesters).set({ marksLockedAt: locked ? new Date() : null, marksLockedById: locked ? u.id : null }).where(eq(semesters.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: locked ? 'marks.locked' : 'marks.unlocked', entityType: 'Semester', entityId: id, before: { marksLockedAt: before.marksLockedAt }, after: { marksLockedAt: row.marksLockedAt, reason } });
    return row;
  }

  // ── Divisions & batches ──
  async createDivision(u: AuthUser, b: { programId: string; name: string; yearOfStudy: number }) {
    await this.ownProgram(u, b.programId);
    const [row] = await this.db.insert(divisions).values({ ...b, name: b.name.toUpperCase() }).returning();
    await this.audit.log({ actorId: u.id, action: 'division.created', entityType: 'Division', entityId: row.id, after: row });
    return row;
  }
  async createBatch(u: AuthUser, b: { divisionId: string; name: string }) {
    const [d] = await this.db.select({ d: divisions }).from(divisions).innerJoin(programs, eq(programs.id, divisions.programId)).innerJoin(departments, eq(departments.id, programs.departmentId)).where(and(eq(divisions.id, b.divisionId), eq(departments.institutionId, u.institutionId)));
    if (!d) throw notFound('Division');
    const [row] = await this.db.insert(batches).values({ ...b, name: b.name.toUpperCase() }).returning();
    await this.audit.log({ actorId: u.id, action: 'batch.created', entityType: 'Batch', entityId: row.id, after: row });
    return row;
  }

  async counts(u: AuthUser) {
    const [{ n: deptCount }] = await this.db.select({ n: count() }).from(departments).where(eq(departments.institutionId, u.institutionId));
    const [{ n: userCount }] = await this.db.select({ n: count() }).from(users).where(eq(users.institutionId, u.institutionId));
    const [{ n: offeringCount }] = await this.db.select({ n: count() }).from(offerings).innerJoin(courses, eq(courses.id, offerings.courseId)).where(eq(courses.institutionId, u.institutionId));
    return { deptCount, userCount, offeringCount };
  }
}
