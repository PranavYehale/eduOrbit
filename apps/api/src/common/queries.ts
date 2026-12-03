import { and, eq, inArray } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { courseStaff, enrollments } from '../db/schema';

export async function enrolledStudentIds(db: DbOrTx, offeringId: string) {
  return (await db.select({ id: enrollments.userId }).from(enrollments).where(and(eq(enrollments.offeringId, offeringId), eq(enrollments.status, 'ACTIVE')))).map((r) => r.id);
}
export async function staffIds(db: DbOrTx, offeringId: string, roles: ('OWNER' | 'INSTRUCTOR' | 'EVALUATOR')[] = ['OWNER', 'INSTRUCTOR']) {
  return (await db.select({ id: courseStaff.userId }).from(courseStaff).where(and(eq(courseStaff.offeringId, offeringId), inArray(courseStaff.role, roles)))).map((r) => r.id);
}
