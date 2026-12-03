import { Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser } from '../common/decorators';
import type { AuthUser } from '../common/auth.types';
import { ZBody, ZQuery } from '../common/zod';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() u: AuthUser,
    @ZQuery(z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20), unread: z.enum(['true', 'false']).optional() }))
    q: { page: number; pageSize: number; unread?: string },
  ) {
    return this.svc.list(u.id, { ...q, unreadOnly: q.unread === 'true' });
  }

  @Post('read')
  async read(@CurrentUser() u: AuthUser, @ZBody(z.object({ ids: z.union([z.literal('all'), z.array(z.string().uuid()).max(200)]) })) b: { ids: string[] | 'all' }) {
    await this.svc.markRead(u.id, b.ids);
    return { ok: true };
  }
}
