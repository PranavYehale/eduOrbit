import { Inject, Injectable } from '@nestjs/common';
import { createUserSchema, PERMISSIONS, ROLE_KEYS, RoleKey } from '@eduorbit/shared';
import { and, asc, count, eq, ilike, inArray, or, SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { batches, departments, divisions, programs, roles, userRoles, users } from '../db/schema';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { randomToken } from '../common/crypto';
import { badRequest, forbidden, fullName, likeTerm, notFound, offsetOf, page } from '../common/http';
import { AuthService, hashPassword } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import { parseCsv } from './csv';

type CreateUser = z.infer<typeof createUserSchema>;

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  private assertCanGrant(actor: AuthUser, rs: RoleKey[]) {
    if (rs.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) throw forbidden('Only a super administrator can grant that role');
  }

  async list(actor: AuthUser, q: { page: number; pageSize: number; q?: string; role?: string; status?: string; departmentId?: string; sort?: string; order: 'asc' | 'desc' }) {
    const conds: SQL[] = [eq(users.institutionId, actor.institutionId)];
    // HODs without institution-wide reporting only see their own department.
    if (!actor.permissions.has(PERMISSIONS.USERS_MANAGE) && actor.departmentId) conds.push(eq(users.departmentId, actor.departmentId));
    if (q.q) {
      const t = likeTerm(q.q);
      conds.push(or(ilike(users.email, t), ilike(users.firstName, t), ilike(users.lastName, t), ilike(users.registrationNo, t), ilike(users.rollNo, t), ilike(users.employeeId, t))!);
    }
    if (q.status) conds.push(eq(users.status, q.status as 'ACTIVE'));
    if (q.departmentId) conds.push(eq(users.departmentId, q.departmentId));
    if (q.role) conds.push(sql`exists (select 1 from ${userRoles} ur join ${roles} r on r.id = ur.role_id where ur.user_id = ${users.id} and r.key = ${q.role})`);
    const where = and(...conds);
    const sortCol = q.sort === 'email' ? users.email : q.sort === 'createdAt' ? users.createdAt : users.lastName;
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ u: users, dept: departments.code, prog: programs.code, div: divisions.name })
        .from(users)
        .leftJoin(departments, eq(departments.id, users.departmentId))
        .leftJoin(programs, eq(programs.id, users.programId))
        .leftJoin(divisions, eq(divisions.id, users.divisionId))
        .where(where)
        .orderBy(q.order === 'desc' ? sql`${sortCol} desc` : asc(sortCol), asc(users.firstName))
        .limit(q.pageSize)
        .offset(offsetOf(q)),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    const roleMap = await this.rolesFor(rows.map((r) => r.u.id));
    return page(
      rows.map((r) => ({ ...this.dto(r.u), department: r.dept, program: r.prog, division: r.div, roles: roleMap.get(r.u.id) ?? [] })),
      total,
      q,
    );
  }

  dto(u: typeof users.$inferSelect) {
    return {
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, name: fullName(u), phone: u.phone, status: u.status,
      registrationNo: u.registrationNo, rollNo: u.rollNo, employeeId: u.employeeId, departmentId: u.departmentId, programId: u.programId,
      divisionId: u.divisionId, batchId: u.batchId, currentSemesterNo: u.currentSemesterNo, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
    };
  }

  async rolesFor(ids: string[]) {
    const map = new Map<string, RoleKey[]>();
    if (!ids.length) return map;
    const rows = await this.db.select({ userId: userRoles.userId, key: roles.key }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(inArray(userRoles.userId, ids));
    for (const r of rows) map.set(r.userId, [...(map.get(r.userId) ?? []), r.key as RoleKey]);
    return map;
  }

  async get(actor: AuthUser, id: string) {
    const [u] = await this.db.select().from(users).where(and(eq(users.id, id), eq(users.institutionId, actor.institutionId)));
    if (!u) throw notFound('User');
    if (!actor.permissions.has(PERMISSIONS.USERS_MANAGE) && actor.departmentId && u.departmentId !== actor.departmentId) throw notFound('User');
    return { ...this.dto(u), roles: (await this.rolesFor([u.id])).get(u.id) ?? [] };
  }

  private async validateRefs(actor: AuthUser, b: Partial<CreateUser>) {
    if (b.departmentId) {
      const [d] = await this.db.select().from(departments).where(and(eq(departments.id, b.departmentId), eq(departments.institutionId, actor.institutionId)));
      if (!d) throw badRequest('Unknown department', { departmentId: 'Unknown department' });
    }
    if (b.programId) {
      const [p] = await this.db.select({ id: programs.id }).from(programs).innerJoin(departments, eq(departments.id, programs.departmentId)).where(and(eq(programs.id, b.programId), eq(departments.institutionId, actor.institutionId)));
      if (!p) throw badRequest('Unknown program', { programId: 'Unknown program' });
    }
    if (b.divisionId) {
      const [d] = await this.db.select({ d: divisions }).from(divisions).where(eq(divisions.id, b.divisionId));
      if (!d || (b.programId && d.d.programId !== b.programId)) throw badRequest('Division does not belong to the program', { divisionId: 'Invalid division' });
    }
    if (b.batchId) {
      const [bt] = await this.db.select().from(batches).where(eq(batches.id, b.batchId));
      if (!bt || (b.divisionId && bt.divisionId !== b.divisionId)) throw badRequest('Batch does not belong to the division', { batchId: 'Invalid batch' });
    }
  }

  async create(actor: AuthUser, b: CreateUser, opts: { sendInvite?: boolean } = { sendInvite: true }) {
    this.assertCanGrant(actor, b.roles);
    await this.validateRefs(actor, b);
    const password = b.password ?? randomToken(18);
    const hash = await hashPassword(password);
    const user = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(users)
        .values({
          institutionId: actor.institutionId, email: b.email, passwordHash: hash, firstName: b.firstName, lastName: b.lastName, phone: b.phone ?? null,
          registrationNo: b.registrationNo ?? null, rollNo: b.rollNo ?? null, employeeId: b.employeeId ?? null, departmentId: b.departmentId ?? null,
          programId: b.programId ?? null, divisionId: b.divisionId ?? null, batchId: b.batchId ?? null, currentSemesterNo: b.currentSemesterNo ?? null,
        })
        .returning();
      await this.setRolesTx(tx, row.id, b.roles);
      await this.audit.log({ actorId: actor.id, action: 'user.created', entityType: 'User', entityId: row.id, after: { ...row, roles: b.roles } }, tx);
      return row;
    });
    if (!b.password && opts.sendInvite !== false) await this.auth.forgotPassword(user.email);
    return { ...this.dto(user), roles: b.roles };
  }

  private async setRolesTx(tx: Parameters<Parameters<Db['transaction']>[0]>[0], userId: string, keys: RoleKey[]) {
    const roleRows = await tx.select().from(roles).where(inArray(roles.key, keys));
    if (roleRows.length !== new Set(keys).size) throw badRequest('Unknown role');
    await tx.delete(userRoles).where(eq(userRoles.userId, userId));
    await tx.insert(userRoles).values(roleRows.map((r) => ({ userId, roleId: r.id })));
  }

  async update(actor: AuthUser, id: string, b: Partial<CreateUser> & { status?: 'ACTIVE' | 'INACTIVE' | 'PENDING' }) {
    const before = await this.get(actor, id);
    if (b.roles) this.assertCanGrant(actor, b.roles);
    if (before.roles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) throw forbidden('Only a super administrator can modify this account');
    if (id === actor.id && (b.status === 'INACTIVE' || (b.roles && !b.roles.some((r) => r === 'COLLEGE_ADMIN' || r === 'SUPER_ADMIN'))))
      throw badRequest('You cannot deactivate yourself or remove your own administrator role');
    await this.validateRefs(actor, b);
    const { roles: newRoles, ...fields } = b;
    const after = await this.db.transaction(async (tx) => {
      const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      const [row] = Object.keys(patch).length ? await tx.update(users).set(patch).where(eq(users.id, id)).returning() : await tx.select().from(users).where(eq(users.id, id));
      if (newRoles) await this.setRolesTx(tx, id, newRoles);
      await this.audit.log({ actorId: actor.id, action: b.status === 'INACTIVE' ? 'user.deactivated' : 'user.updated', entityType: 'User', entityId: id, before, after: { ...patch, roles: newRoles } }, tx);
      return row;
    });
    if (b.status === 'INACTIVE' || newRoles) await this.sessions.revokeAllForUser(id);
    return { ...this.dto(after), roles: newRoles ?? before.roles };
  }

  async sendReset(actor: AuthUser, id: string) {
    const u = await this.get(actor, id);
    await this.auth.forgotPassword(u.email);
    await this.audit.log({ actorId: actor.id, action: 'user.password_reset_sent', entityType: 'User', entityId: id });
  }

  /** Staff lookup for course-owner pickers (faculty/evaluators). Minimal fields only. */
  async lookupStaff(actor: AuthUser, q: string | undefined) {
    const conds: SQL[] = [eq(users.institutionId, actor.institutionId), eq(users.status, 'ACTIVE'), sql`exists (select 1 from ${userRoles} ur join ${roles} r on r.id = ur.role_id where ur.user_id = ${users.id} and r.key in ('FACULTY','EVALUATOR','HOD'))`];
    if (q) {
      const t = likeTerm(q);
      conds.push(or(ilike(users.email, t), ilike(users.firstName, t), ilike(users.lastName, t), ilike(users.employeeId, t))!);
    }
    const rows = await this.db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, employeeId: users.employeeId }).from(users).where(and(...conds)).orderBy(asc(users.firstName)).limit(20);
    return rows.map((r) => ({ ...r, name: fullName(r) }));
  }

  /**
   * CSV columns (header row required): email, firstName, lastName, role, registrationNo, rollNo, employeeId, phone,
   * departmentCode, programCode, yearOfStudy, division, batch, semester
   */
  async importCsv(actor: AuthUser, csv: string, defaultRole: RoleKey, dryRun: boolean) {
    const rows = parseCsv(csv);
    if (rows.length < 2) throw badRequest('The CSV needs a header row and at least one data row');
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (r: string[], name: string) => (r[header.indexOf(name.toLowerCase())] ?? '').trim();
    if (!header.includes('email') || !header.includes('firstname') || !header.includes('lastname')) throw badRequest('Header must include email, firstName, lastName');
    const struct = {
      deps: await this.db.select().from(departments).where(eq(departments.institutionId, actor.institutionId)),
      progs: await this.db.select({ p: programs }).from(programs).innerJoin(departments, eq(departments.id, programs.departmentId)).where(eq(departments.institutionId, actor.institutionId)),
      divs: await this.db.select().from(divisions),
      bats: await this.db.select().from(batches),
    };
    const existing = new Set((await this.db.select({ e: users.email }).from(users)).map((r) => r.e.toLowerCase()));
    const seen = new Set<string>();
    const results: { row: number; email: string; ok: boolean; errors: string[]; data?: CreateUser }[] = [];
    rows.slice(1).forEach((r, i) => {
      const errors: string[] = [];
      const email = col(r, 'email').toLowerCase();
      if (existing.has(email)) errors.push('Email already registered');
      if (seen.has(email)) errors.push('Duplicate email in file');
      seen.add(email);
      const roleRaw = (col(r, 'role') || defaultRole).toUpperCase();
      if (!(ROLE_KEYS as readonly string[]).includes(roleRaw)) errors.push(`Unknown role ${roleRaw}`);
      const dep = col(r, 'departmentCode') ? struct.deps.find((d) => d.code === col(r, 'departmentCode').toUpperCase()) : undefined;
      if (col(r, 'departmentCode') && !dep) errors.push('Unknown department code');
      const prog = col(r, 'programCode') ? struct.progs.find((p) => p.p.code === col(r, 'programCode').toUpperCase() && (!dep || p.p.departmentId === dep.id))?.p : undefined;
      if (col(r, 'programCode') && !prog) errors.push('Unknown program code');
      const year = Number(col(r, 'yearOfStudy') || 1);
      const div = prog && col(r, 'division') ? struct.divs.find((d) => d.programId === prog.id && d.yearOfStudy === year && d.name === col(r, 'division').toUpperCase()) : undefined;
      if (col(r, 'division') && !div) errors.push('Unknown division for program/year');
      const bat = div && col(r, 'batch') ? struct.bats.find((b) => b.divisionId === div.id && b.name === col(r, 'batch').toUpperCase()) : undefined;
      if (col(r, 'batch') && !bat) errors.push('Unknown batch for division');
      const parsed = createUserSchema.safeParse({
        email, firstName: col(r, 'firstName'), lastName: col(r, 'lastName'), roles: [roleRaw], registrationNo: col(r, 'registrationNo') || null,
        rollNo: col(r, 'rollNo') || null, employeeId: col(r, 'employeeId') || null, phone: col(r, 'phone') || null, departmentId: dep?.id ?? prog?.departmentId ?? null,
        programId: prog?.id ?? null, divisionId: div?.id ?? null, batchId: bat?.id ?? null, currentSemesterNo: col(r, 'semester') ? Number(col(r, 'semester')) : null,
      });
      if (!parsed.success) errors.push(...parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`));
      results.push({ row: i + 2, email, ok: errors.length === 0, errors, data: parsed.success ? parsed.data : undefined });
    });
    const valid = results.filter((r) => r.ok);
    if (!dryRun) {
      if (valid.length !== results.length) throw badRequest('Fix all errors before importing (no rows were imported)');
      for (const r of valid) this.assertCanGrant(actor, r.data!.roles);
      for (const r of valid) await this.create(actor, r.data!, { sendInvite: true });
      await this.audit.log({ actorId: actor.id, action: 'users.imported', entityType: 'User', after: { count: valid.length } });
    }
    return { dryRun, total: results.length, valid: valid.length, invalid: results.length - valid.length, rows: results.map(({ data: _d, ...rest }) => rest) };
  }
}
