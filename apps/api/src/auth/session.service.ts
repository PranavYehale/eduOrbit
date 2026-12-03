import { Inject, Injectable } from '@nestjs/common';
import type { Permission, RoleKey } from '@eduorbit/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { config } from '../config';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { permissions, rolePermissions, roles, sessions, userRoles, users } from '../db/schema';
import { randomToken, sha256 } from '../common/crypto';
import type { AuthUser } from '../common/auth.types';

export const SESSION_COOKIE = 'eo_session';
export const CSRF_COOKIE = 'eo_csrf';

@Injectable()
export class SessionService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(userId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const token = randomToken(32);
    const csrfToken = randomToken(24);
    const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600_000);
    await this.db.insert(sessions).values({
      userId,
      tokenHash: sha256(token),
      csrfToken,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    return { token, csrfToken, expiresAt };
  }

  async resolve(token: string | undefined): Promise<AuthUser | null> {
    if (!token || token.length > 200) return null;
    const now = new Date();
    const [row] = await this.db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
      .limit(1);
    if (!row || row.user.status !== 'ACTIVE') return null;
    const access = await this.loadAccess(row.user.id);
    // Sliding activity timestamp (cheap, at most once per minute).
    if (now.getTime() - row.session.lastSeenAt.getTime() > 60_000) {
      await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.session.id));
    }
    return {
      id: row.user.id,
      institutionId: row.user.institutionId,
      email: row.user.email,
      firstName: row.user.firstName,
      lastName: row.user.lastName,
      departmentId: row.user.departmentId,
      roles: access.roles,
      permissions: access.permissions,
      sessionId: row.session.id,
      csrfToken: row.session.csrfToken,
    };
  }

  async loadAccess(userId: string): Promise<{ roles: RoleKey[]; permissions: Set<Permission> }> {
    const rows = await this.db
      .select({ role: roles.key, perm: permissions.key })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(userRoles.userId, userId));
    const roleSet = new Set<RoleKey>();
    const permSet = new Set<Permission>();
    for (const r of rows) {
      roleSet.add(r.role as RoleKey);
      if (r.perm) permSet.add(r.perm as Permission);
    }
    return { roles: [...roleSet], permissions: permSet };
  }

  async revoke(sessionId: string) {
    await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId));
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string) {
    const all = await this.db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    for (const s of all) if (s.id !== exceptSessionId) await this.revoke(s.id);
  }
}
