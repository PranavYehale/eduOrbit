import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { landingPathFor } from '@eduorbit/shared';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { config } from '../config';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { departments, divisions, files, passwordResetTokens, programs, sessions, users, batches } from '../db/schema';
import { AuditService } from '../common/audit.service';
import { badRequest } from '../common/http';
import { randomToken, sha256 } from '../common/crypto';
import type { AuthUser } from '../common/auth.types';
import { NotificationsService } from '../notifications/notifications.service';
import { SessionService } from './session.service';

const ARGON_OPTS: argon2.Options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const RESET_TTL_MIN = 30;

export const hashPassword = (p: string) => argon2.hash(p, ARGON_OPTS);

@Injectable()
export class AuthService {
  private dummyHash: Promise<string> = hashPassword('dummy-password-for-timing-1');

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async login(identifier: string, password: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const id = identifier.trim();
    const [user] = await this.db
      .select()
      .from(users)
      .where(or(eq(sql`lower(${users.email})`, id.toLowerCase()), eq(users.registrationNo, id), eq(users.employeeId, id)))
      .limit(1);
    const generic = new UnauthorizedException('Incorrect email/ID or password');
    if (!user) {
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      throw generic;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException(`Too many failed attempts. Try again after ${user.lockedUntil.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST or reset your password.`);
    }
    const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      await this.db
        .update(users)
        .set({ failedLoginCount: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null })
        .where(eq(users.id, user.id));
      await this.audit.log({ actorId: user.id, action: 'auth.login_failed', entityType: 'User', entityId: user.id, ip: meta.ip });
      throw generic;
    }
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('Your account is not active. Please contact your college administrator.');
    await this.db.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const session = await this.sessions.create(user.id, meta);
    await this.audit.log({ actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ip: meta.ip });
    return session;
  }

  async me(u: AuthUser) {
    const [row] = await this.db
      .select({
        user: users,
        department: { id: departments.id, name: departments.name, code: departments.code },
        program: { id: programs.id, name: programs.name, code: programs.code },
        division: { id: divisions.id, name: divisions.name },
        batch: { id: batches.id, name: batches.name },
      })
      .from(users)
      .leftJoin(departments, eq(departments.id, users.departmentId))
      .leftJoin(programs, eq(programs.id, users.programId))
      .leftJoin(divisions, eq(divisions.id, users.divisionId))
      .leftJoin(batches, eq(batches.id, users.batchId))
      .where(eq(users.id, u.id));
    const x = row.user;
    return {
      id: x.id,
      email: x.email,
      firstName: x.firstName,
      lastName: x.lastName,
      phone: x.phone,
      registrationNo: x.registrationNo,
      rollNo: x.rollNo,
      employeeId: x.employeeId,
      currentSemesterNo: x.currentSemesterNo,
      avatarFileId: x.avatarFileId,
      department: row.department?.id ? row.department : null,
      program: row.program?.id ? row.program : null,
      division: row.division?.id ? row.division : null,
      batch: row.batch?.id ? row.batch : null,
      roles: u.roles,
      permissions: [...u.permissions],
      landing: landingPathFor(u.roles),
      csrfToken: u.csrfToken,
      lastLoginAt: x.lastLoginAt,
    };
  }

  async logout(u: AuthUser) {
    await this.sessions.revoke(u.sessionId);
    await this.audit.log({ actorId: u.id, action: 'auth.logout', entityType: 'User', entityId: u.id });
  }

  /** Always resolves the same way whether or not the email exists (no account enumeration). */
  async forgotPassword(email: string, ip?: string | null) {
    const [user] = await this.db.select().from(users).where(eq(sql`lower(${users.email})`, email.toLowerCase())).limit(1);
    if (!user || user.status !== 'ACTIVE') return;
    const token = randomToken(32);
    await this.db.insert(passwordResetTokens).values({ userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MIN * 60_000) });
    const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await this.notifications.queueEmail(
      user.email,
      'Reset your password',
      `Hello ${user.firstName},\n\nUse this link within ${RESET_TTL_MIN} minutes to set a new password:\n${link}\n\nIf you did not request this, you can ignore this email.`,
    );
    await this.audit.log({ actorId: user.id, action: 'auth.password_reset_requested', entityType: 'User', entityId: user.id, ip });
  }

  async resetPassword(token: string, password: string) {
    const now = new Date();
    const [row] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(and(eq(passwordResetTokens.tokenHash, sha256(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, now)))
      .limit(1);
    if (!row) throw badRequest('This reset link is invalid or has expired. Please request a new one.');
    const hash = await hashPassword(password);
    await this.db.transaction(async (tx) => {
      await tx.update(passwordResetTokens).set({ usedAt: now }).where(eq(passwordResetTokens.userId, row.userId));
      await tx.update(users).set({ passwordHash: hash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, row.userId));
      await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, row.userId), isNull(sessions.revokedAt)));
      await this.audit.log({ actorId: row.userId, action: 'auth.password_reset', entityType: 'User', entityId: row.userId }, tx);
    });
  }

  async changePassword(u: AuthUser, current: string, next: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, u.id));
    if (!(await argon2.verify(user.passwordHash, current).catch(() => false))) throw badRequest('Current password is incorrect', { currentPassword: 'Current password is incorrect' });
    if (current === next) throw badRequest('Choose a password different from the current one', { newPassword: 'Must differ from the current password' });
    await this.db.update(users).set({ passwordHash: await hashPassword(next), passwordChangedAt: new Date() }).where(eq(users.id, u.id));
    await this.sessions.revokeAllForUser(u.id, u.sessionId);
    await this.audit.log({ actorId: u.id, action: 'auth.password_changed', entityType: 'User', entityId: u.id });
  }

  async listSessions(u: AuthUser) {
    const rows = await this.db
      .select({ id: sessions.id, ip: sessions.ip, userAgent: sessions.userAgent, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
    return rows.map((r) => ({ ...r, current: r.id === u.sessionId }));
  }

  async revokeSession(u: AuthUser, sessionId: string) {
    await this.db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, sessionId), eq(sessions.userId, u.id)));
  }

  async updateProfile(u: AuthUser, b: { firstName: string; lastName: string; phone?: string | null; rollNo?: string | null; avatarFileId?: string | null }) {
    if (b.avatarFileId) {
      const [f] = await this.db.select().from(files).where(and(eq(files.id, b.avatarFileId), eq(files.ownerId, u.id), eq(files.purpose, 'AVATAR')));
      if (!f) throw badRequest('Invalid profile photo');
      await this.db.update(files).set({ attachedAt: new Date() }).where(eq(files.id, f.id));
    }
    const [before] = await this.db.select().from(users).where(eq(users.id, u.id));
    const isStudentOnly = u.roles.every((r) => r === 'STUDENT');
    const patch: Partial<typeof users.$inferInsert> = { firstName: b.firstName, lastName: b.lastName, phone: b.phone ?? null };
    if (b.avatarFileId !== undefined) patch.avatarFileId = b.avatarFileId;
    // Students may correct their roll number only if none was assigned by the college.
    if (b.rollNo !== undefined && (!isStudentOnly || !before.rollNo)) patch.rollNo = b.rollNo;
    await this.db.update(users).set(patch).where(eq(users.id, u.id));
    await this.audit.log({
      actorId: u.id,
      action: 'profile.updated',
      entityType: 'User',
      entityId: u.id,
      before: { firstName: before.firstName, lastName: before.lastName, phone: before.phone, rollNo: before.rollNo },
      after: patch,
    });
  }
}
