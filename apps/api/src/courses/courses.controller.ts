import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  courseSchema,
  decideEnrollmentSchema,
  enrollStudentsSchema,
  joinCodeSchema,
  joinCourseSchema,
  offeringSchema,
  paginationQuery,
  PERMISSIONS,
  staffSchema,
  updateOfferingSchema,
} from '@eduorbit/shared';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { limit } from '../common/throttle';
import { ApiZodBody, ZBody, ZQuery } from '../common/zod';
import { CoursesService } from './courses.service';

const P = PERMISSIONS;
const uuidParam = new ParseUUIDPipe();

@ApiTags('courses')
@Controller()
export class CoursesController {
  constructor(private readonly svc: CoursesService) {}

  // Course definitions
  @Get('courses')
  @RequirePermissions(P.COURSES_CREATE, P.COURSES_READ_ALL, P.COURSES_MANAGE_ALL)
  listCourses(@CurrentUser() u: AuthUser, @ZQuery(paginationQuery.extend({ departmentId: z.string().uuid().optional() })) q: z.infer<typeof paginationQuery> & { departmentId?: string }) {
    return this.svc.listCourses(u, q);
  }
  @Post('courses')
  @RequirePermissions(P.COURSES_CREATE)
  @ApiZodBody(courseSchema)
  createCourse(@CurrentUser() u: AuthUser, @ZBody(courseSchema) b: z.infer<typeof courseSchema>) {
    return this.svc.createCourse(u, b);
  }
  @Patch('courses/:id')
  @RequirePermissions(P.COURSES_MANAGE_ALL)
  updateCourse(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(courseSchema) b: z.infer<typeof courseSchema>) {
    return this.svc.updateCourse(u, id, b);
  }

  // Offerings
  @Get('offerings')
  list(
    @CurrentUser() u: AuthUser,
    @ZQuery(paginationQuery.extend({ scope: z.enum(['learning', 'teaching', 'all']).default('learning'), status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(), semesterId: z.string().uuid().optional(), departmentId: z.string().uuid().optional() }))
    q: z.infer<typeof paginationQuery> & { scope: 'learning' | 'teaching' | 'all'; status?: string; semesterId?: string; departmentId?: string },
  ) {
    return this.svc.listOfferings(u, q);
  }
  @Get('offerings/catalog')
  catalog(
    @CurrentUser() u: AuthUser,
    @ZQuery(paginationQuery.extend({ departmentId: z.string().uuid().optional(), programId: z.string().uuid().optional(), semesterNumber: z.coerce.number().int().min(1).max(12).optional() }))
    q: z.infer<typeof paginationQuery> & { departmentId?: string; programId?: string; semesterNumber?: number },
  ) {
    return this.svc.catalog(u, q);
  }
  @Post('offerings')
  @RequirePermissions(P.COURSES_CREATE)
  @ApiZodBody(offeringSchema)
  create(@CurrentUser() u: AuthUser, @ZBody(offeringSchema) b: z.infer<typeof offeringSchema>) {
    return this.svc.createOffering(u, b);
  }
  @Get('offerings/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.getOffering(u, id);
  }
  @Patch('offerings/:id')
  @ApiZodBody(updateOfferingSchema)
  update(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(updateOfferingSchema) b: z.infer<typeof updateOfferingSchema>) {
    return this.svc.updateOffering(u, id, b);
  }
  @Put('offerings/:id/image')
  image(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(z.object({ fileId: z.string().uuid().nullable() })) b: { fileId: string | null }) {
    return this.svc.setImage(u, id, b.fileId);
  }
  @Post('offerings/:id/publish')
  @HttpCode(200)
  publish(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.setStatus(u, id, 'PUBLISHED');
  }
  @Post('offerings/:id/unpublish')
  @HttpCode(200)
  unpublish(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.setStatus(u, id, 'DRAFT');
  }
  @Post('offerings/:id/archive')
  @HttpCode(200)
  archive(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.setStatus(u, id, 'ARCHIVED');
  }
  @Post('offerings/:id/clone')
  @RequirePermissions(P.COURSES_CREATE)
  clone(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(z.object({ semesterId: z.string().uuid(), title: z.string().trim().min(2).max(200) })) b: { semesterId: string; title: string }) {
    return this.svc.clone(u, id, b);
  }

  // Staff
  @Get('offerings/:id/staff')
  staff(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.listStaff(u, id);
  }
  @Post('offerings/:id/staff')
  @ApiZodBody(staffSchema)
  addStaff(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(staffSchema) b: z.infer<typeof staffSchema>) {
    return this.svc.addStaff(u, id, b);
  }
  @Delete('offerings/:id/staff/:staffId')
  removeStaff(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @Param('staffId', uuidParam) staffId: string) {
    return this.svc.removeStaff(u, id, staffId);
  }

  // Join codes & enrollment
  @Post('offerings/:id/join-code')
  @HttpCode(200)
  joinCode(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(joinCodeSchema) b: z.infer<typeof joinCodeSchema>) {
    return this.svc.regenerateJoinCode(u, id, b.expiresInDays);
  }
  @Delete('offerings/:id/join-code')
  revokeCode(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.revokeJoinCode(u, id);
  }
  @Post('enrollments/join')
  @HttpCode(200)
  @Throttle(limit(10))
  @ApiZodBody(joinCourseSchema)
  join(@CurrentUser() u: AuthUser, @ZBody(joinCourseSchema) b: z.infer<typeof joinCourseSchema>) {
    return this.svc.joinByCode(u, b.code);
  }
  @Post('offerings/:id/enroll-request')
  @HttpCode(200)
  request(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.requestEnrollment(u, id);
  }
  @Delete('offerings/:id/enroll-request')
  cancel(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string) {
    return this.svc.cancelRequest(u, id);
  }
  @Get('offerings/:id/students')
  roster(
    @CurrentUser() u: AuthUser,
    @Param('id', uuidParam) id: string,
    @ZQuery(paginationQuery.extend({ status: z.enum(['PENDING', 'APPROVED', 'ACTIVE', 'REJECTED', 'WITHDRAWN', 'COMPLETED']).optional() })) q: z.infer<typeof paginationQuery> & { status?: string },
  ) {
    return this.svc.roster(u, id, q);
  }
  @Post('offerings/:id/students')
  @HttpCode(200)
  @ApiZodBody(enrollStudentsSchema)
  enroll(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @ZBody(enrollStudentsSchema) b: z.infer<typeof enrollStudentsSchema>) {
    return this.svc.enrollStudents(u, id, b.identifiers);
  }
  @Patch('offerings/:id/enrollments/:enrollmentId')
  decide(@CurrentUser() u: AuthUser, @Param('id', uuidParam) id: string, @Param('enrollmentId', uuidParam) eid: string, @ZBody(decideEnrollmentSchema) b: z.infer<typeof decideEnrollmentSchema>) {
    return this.svc.decideEnrollment(u, id, eid, b.status);
  }
}
