import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createUserSchema, importUsersSchema, paginationQuery, PERMISSIONS, ROLE_KEYS, updateUserSchema } from '@eduorbit/shared';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ApiZodBody, ZBody, ZQuery } from '../common/zod';
import { UsersService } from './users.service';

const P = PERMISSIONS;
const listQuery = paginationQuery.extend({
  role: z.enum(ROLE_KEYS).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'PENDING']).optional(),
  departmentId: z.string().uuid().optional(),
});

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly svc: UsersService) {}

  @Get()
  @RequirePermissions(P.USERS_READ)
  list(@CurrentUser() u: AuthUser, @ZQuery(listQuery) q: z.infer<typeof listQuery>) {
    return this.svc.list(u, q);
  }

  @Get('lookup/staff')
  @RequirePermissions(P.TEACH, P.COURSES_CREATE, P.USERS_READ)
  lookup(@CurrentUser() u: AuthUser, @ZQuery(z.object({ q: z.string().trim().max(60).optional() })) q: { q?: string }) {
    return this.svc.lookupStaff(u, q.q);
  }

  @Get(':id')
  @RequirePermissions(P.USERS_READ)
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(u, id);
  }

  @Post()
  @RequirePermissions(P.USERS_MANAGE)
  @ApiZodBody(createUserSchema)
  create(@CurrentUser() u: AuthUser, @ZBody(createUserSchema) b: z.infer<typeof createUserSchema>) {
    return this.svc.create(u, b);
  }

  @Patch(':id')
  @RequirePermissions(P.USERS_MANAGE)
  @ApiZodBody(updateUserSchema)
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(updateUserSchema) b: z.infer<typeof updateUserSchema>) {
    return this.svc.update(u, id, b);
  }

  @Post(':id/send-reset')
  @HttpCode(200)
  @RequirePermissions(P.USERS_MANAGE)
  async reset(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.sendReset(u, id);
    return { ok: true };
  }

  @Post('import')
  @HttpCode(200)
  @RequirePermissions(P.USERS_MANAGE)
  @ApiZodBody(importUsersSchema)
  import(@CurrentUser() u: AuthUser, @ZBody(importUsersSchema) b: z.infer<typeof importUsersSchema>) {
    return this.svc.importCsv(u, b.csv, b.defaultRole, b.dryRun);
  }
}
