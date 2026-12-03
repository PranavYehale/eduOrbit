import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

export const notFound = (what = 'Resource') => new NotFoundException(`${what} not found`);
export const forbidden = (msg = 'You do not have permission to perform this action') => new ForbiddenException(msg);
export const badRequest = (msg: string, fieldErrors?: Record<string, string>) =>
  new BadRequestException({ message: msg, error: 'BadRequest', ...(fieldErrors ? { fieldErrors } : {}) });
export const conflict = (msg: string) => new ConflictException(msg);

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export const page = <T>(items: T[], total: number, p: { page: number; pageSize: number }): Page<T> => ({
  items,
  total,
  page: p.page,
  pageSize: p.pageSize,
});
export const offsetOf = (p: { page: number; pageSize: number }) => (p.page - 1) * p.pageSize;

export const fullName = (u: { firstName: string; lastName: string } | null | undefined) =>
  u ? `${u.firstName} ${u.lastName}`.trim() : null;

/** Escape LIKE wildcards in user search input. */
export const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
