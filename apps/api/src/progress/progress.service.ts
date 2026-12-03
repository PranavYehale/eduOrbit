import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import {
  assignments,
  liveSessions,
  materialCompletions,
  materials,
  quizAttempts,
  quizzes,
  sessionAttendance,
  submissions,
} from '../db/schema';

export interface Tally {
  done: number;
  total: number;
}
export interface CourseProgress {
  offeringId: string;
  video: Tally;
  material: Tally;
  assignment: Tally;
  quiz: Tally;
  webinar: Tally;
  done: number;
  total: number;
  /** null when the course has no required activities yet. */
  percent: number | null;
}

/**
 * Activity-completion progress (NOT academic performance).
 * Counts only REQUIRED, RELEASED/PUBLISHED items:
 *  - materials (isRequired, released, not deleted) → done when marked complete
 *  - assignments (isRequired, published/closed) → done once a final attempt was submitted
 *  - quizzes (published/closed) → done once an attempt was submitted
 *  - live sessions marked COMPLETED with attendance taken → done if the student attended
 * percent = done / total × 100 (rounded down so 99.6% never shows as 100%).
 */
@Injectable()
export class ProgressService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async forStudent(studentId: string, offeringIds: string[]): Promise<Map<string, CourseProgress>> {
    const out = new Map<string, CourseProgress>();
    if (!offeringIds.length) return out;
    for (const id of offeringIds)
      out.set(id, { offeringId: id, video: z(), material: z(), assignment: z(), quiz: z(), webinar: z(), done: 0, total: 0, percent: null });
    const now = new Date();

    const mats = await this.db
      .select({ offeringId: materials.offeringId, kind: materials.kind, done: sql<number>`(${materialCompletions.id} is not null)::int` })
      .from(materials)
      .leftJoin(materialCompletions, and(eq(materialCompletions.materialId, materials.id), eq(materialCompletions.userId, studentId)))
      .where(and(inArray(materials.offeringId, offeringIds), isNull(materials.deletedAt), eq(materials.isRequired, true), or(isNull(materials.releaseAt), lte(materials.releaseAt, now))));
    for (const m of mats) {
      const p = out.get(m.offeringId)!;
      const t = m.kind === 'VIDEO' ? p.video : p.material;
      t.total++;
      t.done += Number(m.done);
    }

    const asg = await this.db
      .select({ offeringId: assignments.offeringId, status: submissions.status, attempts: submissions.attemptCount })
      .from(assignments)
      .leftJoin(submissions, and(eq(submissions.assignmentId, assignments.id), eq(submissions.studentId, studentId)))
      .where(and(inArray(assignments.offeringId, offeringIds), eq(assignments.isRequired, true), inArray(assignments.status, ['PUBLISHED', 'CLOSED'])));
    for (const a of asg) {
      const p = out.get(a.offeringId)!;
      p.assignment.total++;
      if (a.status && a.status !== 'DRAFT' && (a.attempts ?? 0) > 0) p.assignment.done++;
    }

    const qz = await this.db
      .select({
        offeringId: quizzes.offeringId,
        done: sql<number>`(exists (select 1 from ${quizAttempts} qa where qa.quiz_id = ${quizzes.id} and qa.student_id = ${studentId} and qa.status <> 'IN_PROGRESS'))::int`,
      })
      .from(quizzes)
      .where(and(inArray(quizzes.offeringId, offeringIds), inArray(quizzes.status, ['PUBLISHED', 'CLOSED'])));
    for (const q of qz) {
      const p = out.get(q.offeringId)!;
      p.quiz.total++;
      p.quiz.done += Number(q.done);
    }

    const ses = await this.db
      .select({
        offeringId: liveSessions.offeringId,
        done: sql<number>`(exists (select 1 from ${sessionAttendance} sa where sa.session_id = ${liveSessions.id} and sa.user_id = ${studentId} and sa.attended))::int`,
      })
      .from(liveSessions)
      .where(
        and(
          inArray(liveSessions.offeringId, offeringIds),
          eq(liveSessions.status, 'COMPLETED'),
          sql`exists (select 1 from ${sessionAttendance} sa2 where sa2.session_id = ${liveSessions.id})`,
        ),
      );
    for (const s of ses) {
      const p = out.get(s.offeringId)!;
      p.webinar.total++;
      p.webinar.done += Number(s.done);
    }

    for (const p of out.values()) {
      p.total = p.video.total + p.material.total + p.assignment.total + p.quiz.total + p.webinar.total;
      p.done = p.video.done + p.material.done + p.assignment.done + p.quiz.done + p.webinar.done;
      p.percent = p.total ? Math.floor((p.done / p.total) * 100) : null;
    }
    return out;
  }

  async one(studentId: string, offeringId: string) {
    return (await this.forStudent(studentId, [offeringId])).get(offeringId)!;
  }

  /** Count helper for staff dashboards. */
  async materialCount(offeringId: string) {
    const [{ n }] = await this.db.select({ n: count() }).from(materials).where(and(eq(materials.offeringId, offeringId), isNull(materials.deletedAt)));
    return n;
  }
}

function z(): Tally {
  return { done: 0, total: 0 };
}
