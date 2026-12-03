import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { academicYearSchema, batchSchema, departmentSchema, divisionSchema, PERMISSIONS, programSchema, semesterSchema } from '@eduorbit/shared';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ApiZodBody, ZBody } from '../common/zod';
import { AcademicService } from './academic.service';

const P = PERMISSIONS;

@ApiTags('academic')
@Controller('academic')
export class AcademicController {
  constructor(private readonly svc: AcademicService) {}

  @Get('institution')
  institution(@CurrentUser() u: AuthUser) {
    return this.svc.institution(u);
  }
  @Patch('institution')
  @RequirePermissions(P.INSTITUTION_MANAGE)
  updateInstitution(@CurrentUser() u: AuthUser, @ZBody(z.object({ name: z.string().trim().min(2).max(200), timezone: z.string().trim().min(3).max(60) })) b: { name: string; timezone: string }) {
    return this.svc.updateInstitution(u, b);
  }

  @Get('structure')
  structure(@CurrentUser() u: AuthUser) {
    return this.svc.structure(u);
  }

  @Post('departments')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(departmentSchema)
  createDepartment(@CurrentUser() u: AuthUser, @ZBody(departmentSchema) b: z.infer<typeof departmentSchema>) {
    return this.svc.createDepartment(u, b);
  }
  @Patch('departments/:id')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  updateDepartment(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(departmentSchema) b: z.infer<typeof departmentSchema>) {
    return this.svc.updateDepartment(u, id, b);
  }
  @Delete('departments/:id')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  async deleteDepartment(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.deleteDepartment(u, id);
    return { ok: true };
  }

  @Post('programs')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(programSchema)
  createProgram(@CurrentUser() u: AuthUser, @ZBody(programSchema) b: z.infer<typeof programSchema>) {
    return this.svc.createProgram(u, b);
  }
  @Patch('programs/:id')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  updateProgram(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(programSchema) b: z.infer<typeof programSchema>) {
    return this.svc.updateProgram(u, id, b);
  }

  @Post('academic-years')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(academicYearSchema)
  createYear(@CurrentUser() u: AuthUser, @ZBody(academicYearSchema) b: z.infer<typeof academicYearSchema>) {
    return this.svc.createYear(u, b);
  }
  @Patch('academic-years/:id')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  updateYear(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(academicYearSchema) b: z.infer<typeof academicYearSchema>) {
    return this.svc.updateYear(u, id, b);
  }

  @Post('semesters')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(semesterSchema)
  createSemester(@CurrentUser() u: AuthUser, @ZBody(semesterSchema) b: z.infer<typeof semesterSchema>) {
    return this.svc.createSemester(u, b);
  }
  @Patch('semesters/:id')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  updateSemester(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(semesterSchema) b: z.infer<typeof semesterSchema>) {
    return this.svc.updateSemester(u, id, b);
  }
  @Post('semesters/:id/marks-lock')
  @HttpCode(200)
  @RequirePermissions(P.MARKS_LOCK)
  lock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ZBody(z.object({ locked: z.boolean(), reason: z.string().trim().max(500).optional().nullable() })) b: { locked: boolean; reason?: string | null }) {
    return this.svc.setMarksLock(u, id, b.locked, b.reason);
  }

  @Post('divisions')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(divisionSchema)
  createDivision(@CurrentUser() u: AuthUser, @ZBody(divisionSchema) b: z.infer<typeof divisionSchema>) {
    return this.svc.createDivision(u, b);
  }
  @Post('batches')
  @RequirePermissions(P.ACADEMIC_MANAGE)
  @ApiZodBody(batchSchema)
  createBatch(@CurrentUser() u: AuthUser, @ZBody(batchSchema) b: z.infer<typeof batchSchema>) {
    return this.svc.createBatch(u, b);
  }
}
