import { Inject, Injectable } from '@nestjs/common';
import { materialSchema, unitSchema } from '@eduorbit/shared';
import { and, asc, count, eq, inArray, isNull, max, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { assignments, files, materialCompletions, materials, quizzes, submissions, units } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, forbidden, notFound } from '../common/http';
import { NotificationsService } from '../notifications/notifications.service';
import { enrolledStudentIds } from '../common/queries';

type MaterialInput = z.infer<typeof materialSchema>;
type UnitInput = z.infer<typeof unitSchema>;

@Injectable()
export class ContentService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async content(u: AuthUser, offeringId: string) {
    const a = await this.access.assertView(u, offeringId);
    const staffView = a.canManage || a.isOverseer || a.isEvaluator;
    const now = new Date();
    const [unitRows, matRows, asgRows, quizRows] = await Promise.all([
      this.db.select().from(units).where(eq(units.offeringId, offeringId)).orderBy(asc(units.position)),
      this.db
        .select({ m: materials, f: { id: files.id, name: files.originalName, mimeType: files.mimeType, sizeBytes: files.sizeBytes } })
        .from(materials)
        .leftJoin(files, eq(files.id, materials.fileId))
        .where(and(eq(materials.offeringId, offeringId), isNull(materials.deletedAt)))
        .orderBy(asc(materials.position), asc(materials.createdAt)),
      this.db
        .select({ a: assignments, subStatus: submissions.status })
        .from(assignments)
        .leftJoin(submissions, and(eq(submissions.assignmentId, assignments.id), eq(submissions.studentId, u.id)))
        .where(and(eq(assignments.offeringId, offeringId), staffView ? sql`true` : inArray(assignments.status, ['PUBLISHED', 'CLOSED'])))
        .orderBy(asc(assignments.dueAt)),
      this.db.select().from(quizzes).where(and(eq(quizzes.offeringId, offeringId), staffView ? sql`true` : inArray(quizzes.status, ['PUBLISHED', 'CLOSED']))).orderBy(asc(quizzes.startAt)),
    ]);
    const completed = new Set(
      a.isLearner && matRows.length
        ? (await this.db.select({ id: materialCompletions.materialId }).from(materialCompletions).where(and(eq(materialCompletions.userId, u.id), inArray(materialCompletions.materialId, matRows.map((m) => m.m.id))))).map((r) => r.id)
        : [],
    );
    const isReleased = (d: Date | null) => !d || d <= now;
    const shapeMaterial = (r: (typeof matRows)[number]) => {
      const released = isReleased(r.m.releaseAt);
      const hidden = !staffView && !released;
      return {
        id: r.m.id,
        unitId: r.m.unitId,
        title: r.m.title,
        description: r.m.description,
        kind: r.m.kind,
        url: hidden ? null : r.m.url,
        body: hidden ? null : r.m.body,
        file: hidden || !r.f?.id ? null : r.f,
        position: r.m.position,
        isDownloadable: r.m.isDownloadable,
        isRequired: r.m.isRequired,
        releaseAt: r.m.releaseAt,
        locked: !released,
        completed: completed.has(r.m.id),
        updatedAt: r.m.updatedAt,
      };
    };
    const shapeAssignment = (r: (typeof asgRows)[number]) => ({
      id: r.a.id,
      unitId: r.a.unitId,
      title: r.a.title,
      kind: r.a.kind,
      status: r.a.status,
      dueAt: r.a.dueAt,
      maxMarks: r.a.maxMarks,
      isRequired: r.a.isRequired,
      submissionStatus: a.isLearner ? r.subStatus ?? 'NOT_STARTED' : undefined,
    });
    const visibleUnits = unitRows.filter((un) => staffView || true);
    const tally = (list: ReturnType<typeof shapeMaterial>[], asg: ReturnType<typeof shapeAssignment>[]) => ({
      video: list.filter((m) => m.kind === 'VIDEO').length,
      material: list.filter((m) => m.kind === 'FILE' || m.kind === 'NOTE').length,
      link: list.filter((m) => m.kind === 'LINK').length,
      assignment: asg.length,
      completedRequired: list.filter((m) => m.isRequired && m.completed && !m.locked).length,
      totalRequired: list.filter((m) => m.isRequired && !m.locked).length,
    });
    const mats = matRows.map(shapeMaterial);
    const asgs = asgRows.map(shapeAssignment);
    const unitsOut = visibleUnits.map((un) => {
      const um = mats.filter((m) => m.unitId === un.id);
      const ua = asgs.filter((x) => x.unitId === un.id);
      return { id: un.id, title: un.title, description: un.description, position: un.position, releaseAt: un.releaseAt, locked: !isReleased(un.releaseAt), materials: um, assignments: ua, counts: tally(um, ua) };
    });
    const looseM = mats.filter((m) => !m.unitId || !unitRows.some((un) => un.id === m.unitId));
    const looseA = asgs.filter((x) => !x.unitId || !unitRows.some((un) => un.id === x.unitId));
    return {
      offeringId,
      units: unitsOut,
      general: { materials: looseM, assignments: looseA, counts: tally(looseM, looseA) },
      counts: { ...tally(mats, asgs), quiz: quizRows.length },
      quizzes: quizRows.map((q) => ({ id: q.id, title: q.title, startAt: q.startAt, endAt: q.endAt, status: q.status })),
      canManage: a.canManage,
    };
  }

  // ── Units ──
  async createUnit(u: AuthUser, offeringId: string, b: UnitInput) {
    await this.access.assertManage(u, offeringId);
    const [{ m }] = await this.db.select({ m: max(units.position) }).from(units).where(eq(units.offeringId, offeringId));
    const [row] = await this.db.insert(units).values({ offeringId, title: b.title, description: b.description, releaseAt: b.releaseAt, position: (m ?? 0) + 1 }).returning();
    await this.audit.log({ actorId: u.id, action: 'unit.created', entityType: 'CourseUnit', entityId: row.id, after: row });
    return row;
  }
  private async unitWithAccess(u: AuthUser, id: string) {
    const [un] = await this.db.select().from(units).where(eq(units.id, id));
    if (!un) throw notFound('Unit');
    await this.access.assertManage(u, un.offeringId);
    return un;
  }
  async updateUnit(u: AuthUser, id: string, b: UnitInput) {
    const before = await this.unitWithAccess(u, id);
    const [row] = await this.db.update(units).set({ title: b.title, description: b.description, releaseAt: b.releaseAt }).where(eq(units.id, id)).returning();
    await this.audit.log({ actorId: u.id, action: 'unit.updated', entityType: 'CourseUnit', entityId: id, before, after: row });
    return row;
  }
  async deleteUnit(u: AuthUser, id: string) {
    const un = await this.unitWithAccess(u, id);
    const [{ n }] = await this.db.select({ n: count() }).from(materials).where(and(eq(materials.unitId, id), isNull(materials.deletedAt)));
    const [{ a }] = await this.db.select({ a: count() }).from(assignments).where(eq(assignments.unitId, id));
    if (n || a) throw badRequest('Move or delete this unit’s materials and assignments first');
    await this.db.delete(units).where(eq(units.id, id));
    await this.audit.log({ actorId: u.id, action: 'unit.deleted', entityType: 'CourseUnit', entityId: id, before: un });
    return { ok: true };
  }
  async reorderUnits(u: AuthUser, offeringId: string, ids: string[]) {
    await this.access.assertManage(u, offeringId);
    const existing = await this.db.select({ id: units.id }).from(units).where(eq(units.offeringId, offeringId));
    if (existing.length !== ids.length || !existing.every((e) => ids.includes(e.id))) throw badRequest('Provide every unit of this course exactly once');
    await this.db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) await tx.update(units).set({ position: i + 1 }).where(eq(units.id, id));
    });
    return { ok: true };
  }

  // ── Materials ──
  private async checkMaterialRefs(u: AuthUser, offeringId: string, b: Partial<MaterialInput>) {
    if (b.unitId) {
      const [un] = await this.db.select().from(units).where(and(eq(units.id, b.unitId), eq(units.offeringId, offeringId)));
      if (!un) throw badRequest('Unknown unit', { unitId: 'Unknown unit' });
    }
    if (b.fileId) {
      const [f] = await this.db.select().from(files).where(eq(files.id, b.fileId));
      if (!f || f.purpose !== 'MATERIAL') throw badRequest('Upload the file again', { fileId: 'Invalid file' });
      if (f.ownerId !== u.id && !f.attachedAt) throw forbidden('You can only attach files you uploaded');
      await this.db.update(files).set({ attachedAt: f.attachedAt ?? new Date() }).where(eq(files.id, f.id));
    }
  }

  async createMaterial(u: AuthUser, offeringId: string, b: MaterialInput) {
    const a = await this.access.assertManage(u, offeringId);
    await this.checkMaterialRefs(u, offeringId, b);
    const [{ m }] = await this.db.select({ m: max(materials.position) }).from(materials).where(and(eq(materials.offeringId, offeringId), b.unitId ? eq(materials.unitId, b.unitId) : isNull(materials.unitId)));
    const [row] = await this.db
      .insert(materials)
      .values({ offeringId, unitId: b.unitId, title: b.title, description: b.description, kind: b.kind, fileId: b.fileId, url: b.url, body: b.body, isDownloadable: b.isDownloadable, isRequired: b.isRequired, releaseAt: b.releaseAt, position: (m ?? 0) + 1, createdById: u.id })
      .returning();
    await this.audit.log({ actorId: u.id, action: 'material.created', entityType: 'LearningMaterial', entityId: row.id, after: row });
    if (a.offering.status === 'PUBLISHED' && (!row.releaseAt || row.releaseAt <= new Date())) {
      await this.notifications.notify({ userIds: await enrolledStudentIds(this.db, offeringId), type: 'material.added', title: `New material in ${a.offering.title}: ${row.title}`, link: `/student/courses/${offeringId}/content` });
    }
    return row;
  }

  private async materialWithAccess(u: AuthUser, id: string) {
    const [m] = await this.db.select().from(materials).where(and(eq(materials.id, id), isNull(materials.deletedAt)));
    if (!m) throw notFound('Material');
    await this.access.assertManage(u, m.offeringId);
    return m;
  }
  async updateMaterial(u: AuthUser, id: string, b: MaterialInput) {
    const before = await this.materialWithAccess(u, id);
    await this.checkMaterialRefs(u, before.offeringId, b);
    const [row] = await this.db
      .update(materials)
      .set({ unitId: b.unitId, title: b.title, description: b.description, kind: b.kind, fileId: b.fileId, url: b.url, body: b.body, isDownloadable: b.isDownloadable, isRequired: b.isRequired, releaseAt: b.releaseAt })
      .where(eq(materials.id, id))
      .returning();
    await this.audit.log({ actorId: u.id, action: before.fileId !== row.fileId ? 'material.file_replaced' : 'material.updated', entityType: 'LearningMaterial', entityId: id, before, after: row });
    return row;
  }
  async deleteMaterial(u: AuthUser, id: string) {
    const before = await this.materialWithAccess(u, id);
    await this.db.update(materials).set({ deletedAt: new Date() }).where(eq(materials.id, id));
    await this.audit.log({ actorId: u.id, action: 'material.deleted', entityType: 'LearningMaterial', entityId: id, before });
    return { ok: true };
  }
  async reorderMaterials(u: AuthUser, offeringId: string, b: { unitId: string | null; ids: string[] }) {
    await this.access.assertManage(u, offeringId);
    const rows = await this.db.select({ id: materials.id }).from(materials).where(and(eq(materials.offeringId, offeringId), inArray(materials.id, b.ids), isNull(materials.deletedAt)));
    if (rows.length !== b.ids.length) throw badRequest('Unknown material in list');
    await this.db.transaction(async (tx) => {
      for (const [i, id] of b.ids.entries()) await tx.update(materials).set({ position: i + 1, unitId: b.unitId }).where(eq(materials.id, id));
    });
    return { ok: true };
  }

  async setCompletion(u: AuthUser, id: string, done: boolean) {
    const [m] = await this.db.select().from(materials).where(and(eq(materials.id, id), isNull(materials.deletedAt)));
    if (!m) throw notFound('Material');
    const a = await this.access.offering(u, m.offeringId);
    if (!a.isLearner) throw forbidden('Only enrolled students track completion');
    if (m.releaseAt && m.releaseAt > new Date()) throw badRequest('This material is not available yet');
    if (done) await this.db.insert(materialCompletions).values({ materialId: id, userId: u.id }).onConflictDoNothing();
    else await this.db.delete(materialCompletions).where(and(eq(materialCompletions.materialId, id), eq(materialCompletions.userId, u.id)));
    return { ok: true, completed: done };
  }
}
