import { Inject, Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@eduorbit/shared';
import { and, eq } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { courseStaff, courses, enrollments, offerings } from '../db/schema';
import type { AuthUser } from './auth.types';
import { forbidden, notFound } from './http';

export type OfferingRow = typeof offerings.$inferSelect;
export type CourseRow = typeof courses.$inferSelect;

export interface OfferingAccess {
  offering: OfferingRow;
  course: CourseRow;
  staffRoles: ('OWNER' | 'INSTRUCTOR' | 'EVALUATOR')[];
  enrollmentStatus: string | null;
  isAdmin: boolean;
  isOwner: boolean;
  isInstructor: boolean;
  isEvaluator: boolean;
  /** Read-only oversight (HOD of the department, or institution-wide readers). */
  isOverseer: boolean;
  /** Student with an ACTIVE/COMPLETED enrollment. */
  isLearner: boolean;
  /** Manage content, assignments, sessions, announcements. */
  canManage: boolean;
  /** Manage staff, enrollment settings, assessment scheme, publish/archive. */
  canAdminister: boolean;
  /** Evaluate every submission in the offering (evaluators only see assigned ones). */
  canEvaluateAll: boolean;
  canView: boolean;
}

/**
 * Single source of truth for course-scoped authorization. Every course-level
 * service calls this before reading or writing data — the UI hiding a button is never enough.
 */
@Injectable()
export class AccessService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async offering(user: AuthUser, offeringId: string): Promise<OfferingAccess> {
    const [row] = await this.db
      .select({ offering: offerings, course: courses })
      .from(offerings)
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .where(eq(offerings.id, offeringId))
      .limit(1);
    if (!row) throw notFound('Course');
    const superAdmin = user.roles.includes('SUPER_ADMIN');
    if (!superAdmin && row.course.institutionId !== user.institutionId) throw notFound('Course');

    const [staff, [enr]] = await Promise.all([
      this.db.select({ role: courseStaff.role }).from(courseStaff).where(and(eq(courseStaff.offeringId, offeringId), eq(courseStaff.userId, user.id))),
      this.db.select({ status: enrollments.status }).from(enrollments).where(and(eq(enrollments.offeringId, offeringId), eq(enrollments.userId, user.id))).limit(1),
    ]);
    const staffRoles = staff.map((s) => s.role);
    const isAdmin = user.permissions.has(PERMISSIONS.COURSES_MANAGE_ALL);
    const isOwner = staffRoles.includes('OWNER');
    const isInstructor = staffRoles.includes('INSTRUCTOR');
    const isEvaluator = staffRoles.includes('EVALUATOR');
    const isOverseer =
      user.permissions.has(PERMISSIONS.REPORTS_INSTITUTION) ||
      (user.permissions.has(PERMISSIONS.COURSES_READ_ALL) && (!user.departmentId || user.departmentId === row.course.departmentId) && !user.roles.every((r) => r === 'STUDENT'));
    const enrollmentStatus = enr?.status ?? null;
    const isLearner = enrollmentStatus === 'ACTIVE' || enrollmentStatus === 'COMPLETED';
    const canManage = isAdmin || isOwner || isInstructor;
    const canAdminister = isAdmin || isOwner;
    return {
      offering: row.offering,
      course: row.course,
      staffRoles,
      enrollmentStatus,
      isAdmin,
      isOwner,
      isInstructor,
      isEvaluator,
      isOverseer,
      isLearner,
      canManage,
      canAdminister,
      canEvaluateAll: canManage,
      canView: canManage || isEvaluator || isOverseer || (isLearner && row.offering.status !== 'DRAFT'),
    };
  }

  async assertView(user: AuthUser, offeringId: string) {
    const a = await this.offering(user, offeringId);
    if (!a.canView) throw a.enrollmentStatus === null && !a.staffRoles.length ? notFound('Course') : forbidden('You are not enrolled in this course');
    return a;
  }
  async assertManage(user: AuthUser, offeringId: string) {
    const a = await this.offering(user, offeringId);
    if (!a.canManage) throw a.canView ? forbidden() : notFound('Course');
    return a;
  }
  async assertAdminister(user: AuthUser, offeringId: string) {
    const a = await this.offering(user, offeringId);
    if (!a.canAdminister) throw a.canView ? forbidden('Only the course owner or an administrator can do this') : notFound('Course');
    return a;
  }
}
