import type { Permission, RoleKey } from '@eduorbit/shared';

export interface AuthUser {
  id: string;
  institutionId: string;
  email: string;
  firstName: string;
  lastName: string;
  departmentId: string | null;
  roles: RoleKey[];
  permissions: Set<Permission>;
  sessionId: string;
  csrfToken: string;
}

export const has = (u: AuthUser, p: Permission) => u.permissions.has(p);
export const hasAny = (u: AuthUser, ...ps: Permission[]) => ps.some((p) => u.permissions.has(p));
