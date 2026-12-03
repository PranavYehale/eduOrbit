import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { limit } from '../common/throttle';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  landingPathFor,
  loginSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from '@eduorbit/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { config } from '../config';
import type { AuthUser } from '../common/auth.types';
import { ClientIp, CurrentUser, Public } from '../common/decorators';
import { ApiZodBody, ZBody } from '../common/zod';
import { AuthService } from './auth.service';
import { CSRF_COOKIE, SESSION_COOKIE, SessionService } from './session.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService) {}

  @Public()
  @Throttle(limit(10))
  @Post('login')
  @HttpCode(200)
  @ApiZodBody(loginSchema)
  async login(@ZBody(loginSchema) body: z.infer<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @ClientIp() ip: string | null) {
    const s = await this.auth.login(body.identifier, body.password, { ip, userAgent: req.headers['user-agent'] ?? null });
    const base = { sameSite: 'lax' as const, secure: config.cookieSecure, path: '/', expires: s.expiresAt };
    res.cookie(SESSION_COOKIE, s.token, { ...base, httpOnly: true });
    res.cookie(CSRF_COOKIE, s.csrfToken, { ...base, httpOnly: false });
    const user = await this.sessions.resolve(s.token);
    return { ok: true, landing: landingPathFor(user?.roles ?? []), csrfToken: s.csrfToken };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(u);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.clearCookie(CSRF_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u);
  }

  @Public()
  @Throttle(limit(5))
  @Post('forgot-password')
  @HttpCode(200)
  @ApiZodBody(forgotPasswordSchema)
  async forgot(@ZBody(forgotPasswordSchema) b: z.infer<typeof forgotPasswordSchema>, @ClientIp() ip: string | null) {
    await this.auth.forgotPassword(b.email, ip);
    return { ok: true, message: 'If an account exists for that email, a reset link has been sent.' };
  }

  @Public()
  @Throttle(limit(10))
  @Post('reset-password')
  @HttpCode(200)
  @ApiZodBody(resetPasswordSchema)
  async reset(@ZBody(resetPasswordSchema) b: z.infer<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(b.token, b.password);
    return { ok: true };
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiZodBody(changePasswordSchema)
  async change(@CurrentUser() u: AuthUser, @ZBody(changePasswordSchema) b: z.infer<typeof changePasswordSchema>) {
    await this.auth.changePassword(u, b.currentPassword, b.newPassword);
    return { ok: true };
  }

  @Get('sessions')
  listSessions(@CurrentUser() u: AuthUser) {
    return this.auth.listSessions(u);
  }

  @Delete('sessions/:id')
  async revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.auth.revokeSession(u, id);
    return { ok: true };
  }

  @Patch('profile')
  @ApiZodBody(updateProfileSchema)
  async profile(@CurrentUser() u: AuthUser, @ZBody(updateProfileSchema) b: z.infer<typeof updateProfileSchema>) {
    await this.auth.updateProfile(u, b);
    return this.auth.me(u);
  }
}
