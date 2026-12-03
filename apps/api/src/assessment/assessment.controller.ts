import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { assessmentSchemeSchema, manualMarksSchema, PERMISSIONS } from '@eduorbit/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ApiZodBody, ZBody, ZQuery } from '../common/zod';
import { AssessmentService } from './assessment.service';

const id = new ParseUUIDPipe();

@ApiTags('assessment')
@Controller()
export class AssessmentController {
  constructor(private readonly svc: AssessmentService) {}

  @Get('assessment-schemes')
  list(@CurrentUser() u: AuthUser, @ZQuery(z.object({ all: z.enum(['true', 'false']).optional() })) q: { all?: string }) {
    return this.svc.listSchemes(u, q.all === 'true');
  }
  @Post('assessment-schemes')
  @RequirePermissions(PERMISSIONS.ASSESSMENT_SCHEMES_MANAGE)
  @ApiZodBody(assessmentSchemeSchema)
  create(@CurrentUser() u: AuthUser, @ZBody(assessmentSchemeSchema) b: z.infer<typeof assessmentSchemeSchema>) {
    return this.svc.createScheme(u, b);
  }
  @Patch('assessment-schemes/:id/active')
  @RequirePermissions(PERMISSIONS.ASSESSMENT_SCHEMES_MANAGE)
  active(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(z.object({ isActive: z.boolean() })) b: { isActive: boolean }) {
    return this.svc.setSchemeActive(u, sid, b.isActive);
  }

  @Get('offerings/:id/gradebook')
  gradebook(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.gradebook(u, oid);
  }
  @Get('offerings/:id/internal-marks')
  internal(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.internalMarks(u, oid);
  }
  @Get('offerings/:id/internal-marks/export')
  async export(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZQuery(z.object({ format: z.enum(['csv', 'xlsx']).default('xlsx') })) q: { format: 'csv' | 'xlsx' }, @Res() res: Response) {
    const f = await this.svc.exportInternal(u, oid, q.format);
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.filename}"`);
    res.send(f.body);
  }
  @Post('offerings/:id/internal-marks/finalize')
  @HttpCode(200)
  finalize(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.finalize(u, oid);
  }
  @Post('offerings/:id/internal-marks/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.approve(u, oid);
  }
  @Get('offerings/:id/mark-entries')
  manual(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.listManual(u, oid);
  }
  @Post('offerings/:id/mark-entries')
  @HttpCode(200)
  @ApiZodBody(manualMarksSchema)
  saveManual(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(manualMarksSchema) b: z.infer<typeof manualMarksSchema>) {
    return this.svc.saveManual(u, oid, b);
  }
  @Post('offerings/:id/mark-entries/publish')
  @HttpCode(200)
  publishManual(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(z.object({ componentId: z.string().uuid(), title: z.string().trim().min(1).max(120) })) b: { componentId: string; title: string }) {
    return this.svc.publishManual(u, oid, b);
  }
}
