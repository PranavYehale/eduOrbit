import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { paginationQuery, PERMISSIONS } from '@eduorbit/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZQuery } from '../common/zod';
import { ReportsService } from './reports.service';

@ApiTags('dashboards & reports')
@Controller()
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  @Get('dashboard/student')
  student(@CurrentUser() u: AuthUser) {
    return this.svc.studentDashboard(u);
  }
  @Get('dashboard/faculty')
  faculty(@CurrentUser() u: AuthUser) {
    return this.svc.facultyDashboard(u);
  }
  @Get('dashboard/admin')
  @RequirePermissions(PERMISSIONS.REPORTS_INSTITUTION, PERMISSIONS.REPORTS_DEPARTMENT)
  admin(@CurrentUser() u: AuthUser, @ZQuery(z.object({ semesterId: z.string().uuid().optional(), departmentId: z.string().uuid().optional() })) q: { semesterId?: string; departmentId?: string }) {
    return this.svc.adminDashboard(u, q);
  }
  @Get('me/progress')
  progress(@CurrentUser() u: AuthUser) {
    return this.svc.myProgress(u);
  }
  @Get('reports/course-performance/:offeringId')
  course(@CurrentUser() u: AuthUser, @Param('offeringId', ParseUUIDPipe) id: string) {
    return this.svc.coursePerformance(u, id);
  }
  @Get('reports/course-performance/:offeringId/csv')
  async courseCsv(@CurrentUser() u: AuthUser, @Param('offeringId', ParseUUIDPipe) id: string, @Res() res: Response) {
    const csv = await this.svc.coursePerformanceCsv(u, id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="course-performance.csv"');
    res.send('﻿' + csv);
  }
  @Get('audit-logs')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  audit(
    @CurrentUser() u: AuthUser,
    @ZQuery(paginationQuery.extend({ entityType: z.string().max(60).optional(), actorId: z.string().uuid().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() }))
    q: z.infer<typeof paginationQuery> & { entityType?: string; actorId?: string; from?: Date; to?: Date },
  ) {
    return this.svc.auditLogs(u, q);
  }
}
