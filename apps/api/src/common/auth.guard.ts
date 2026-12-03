import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@eduorbit/shared';
import type { Request } from 'express';
import { SESSION_COOKIE, SessionService } from '../auth/session.service';
import type { AuthUser } from './auth.types';
import { safeEqual } from './crypto';
import { IS_PUBLIC, PERMISSIONS_KEY } from './decorators';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard: resolves the session cookie, enforces CSRF (double-submit token
 * in the X-CSRF-Token header) on state-changing requests, and checks route permissions.
 * Fine-grained resource checks (course staff / enrollment / ownership) happen in services.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const user = token ? await this.sessions.resolve(token) : null;
    if (user) req.user = user;
    if (isPublic) return true;
    if (!user) throw new UnauthorizedException('Please sign in to continue');

    if (!SAFE_METHODS.has(req.method)) {
      const header = req.header('x-csrf-token') ?? '';
      if (!header || !safeEqual(header, user.csrfToken)) throw new ForbiddenException('Security token missing or expired. Refresh the page and try again.');
    }

    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (required?.length && !required.some((p) => user.permissions.has(p))) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}
