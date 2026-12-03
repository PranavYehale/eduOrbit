import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { announcementSchema, attendanceSchema, calendarEventSchema, postSchema, reviewSchema, threadSchema, webinarSchema, webinarStatusSchema } from '@eduorbit/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser, Public } from '../common/decorators';
import { limit } from '../common/throttle';
import { ApiZodBody, ZBody, ZQuery } from '../common/zod';
import { CommunicationService } from './communication.service';
import { CommunityService } from './community.service';

const id = new ParseUUIDPipe();

@ApiTags('activities')
@Controller()
export class ActivitiesController {
  constructor(private readonly comm: CommunicationService, private readonly community: CommunityService) {}

  // Announcements
  @Get('announcements')
  announcements(@CurrentUser() u: AuthUser, @ZQuery(z.object({ offeringId: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) })) q: { offeringId?: string; limit: number }) {
    return this.comm.listAnnouncements(u, q);
  }
  @Post('announcements')
  @ApiZodBody(announcementSchema)
  createAnnouncement(@CurrentUser() u: AuthUser, @ZBody(announcementSchema) b: z.infer<typeof announcementSchema>) {
    return this.comm.createAnnouncement(u, b);
  }
  @Patch('announcements/:id')
  updateAnnouncement(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(announcementSchema) b: z.infer<typeof announcementSchema>) {
    return this.comm.updateAnnouncement(u, aid, b);
  }
  @Delete('announcements/:id')
  deleteAnnouncement(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.comm.deleteAnnouncement(u, aid);
  }

  // Calendar
  @Get('calendar')
  calendar(@CurrentUser() u: AuthUser, @ZQuery(z.object({ from: z.coerce.date(), to: z.coerce.date(), offeringId: z.string().uuid().optional() })) q: { from: Date; to: Date; offeringId?: string }) {
    return this.comm.calendar(u, q);
  }
  @Post('calendar/events')
  @ApiZodBody(calendarEventSchema)
  createEvent(@CurrentUser() u: AuthUser, @ZBody(calendarEventSchema) b: z.infer<typeof calendarEventSchema>) {
    return this.comm.createEvent(u, b);
  }
  @Delete('calendar/events/:id')
  deleteEvent(@CurrentUser() u: AuthUser, @Param('id', id) eid: string) {
    return this.comm.deleteEvent(u, eid);
  }

  // Lectures & webinars
  @Get('offerings/:id/sessions')
  sessions(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.comm.sessions(u, oid);
  }
  @Get('me/sessions')
  upcoming(@CurrentUser() u: AuthUser) {
    return this.comm.upcomingSessions(u);
  }
  @Post('offerings/:id/sessions')
  @ApiZodBody(webinarSchema)
  createSession(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(webinarSchema) b: z.infer<typeof webinarSchema>) {
    return this.comm.createSession(u, oid, b);
  }
  @Patch('sessions/:id')
  updateSession(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(webinarSchema) b: z.infer<typeof webinarSchema>) {
    return this.comm.updateSession(u, sid, b);
  }
  @Post('sessions/:id/status')
  @HttpCode(200)
  sessionStatus(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(webinarStatusSchema) b: z.infer<typeof webinarStatusSchema>) {
    return this.comm.setSessionStatus(u, sid, b.status);
  }
  @Get('sessions/:id/attendance')
  attendance(@CurrentUser() u: AuthUser, @Param('id', id) sid: string) {
    return this.comm.attendance(u, sid);
  }
  @Put('sessions/:id/attendance')
  recordAttendance(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(attendanceSchema) b: z.infer<typeof attendanceSchema>) {
    return this.comm.recordAttendance(u, sid, b.attendedUserIds);
  }

  // Discussions
  @Get('discussions')
  threads(@CurrentUser() u: AuthUser, @ZQuery(z.object({ offeringId: z.string().uuid().optional(), q: z.string().trim().max(80).optional() })) q: { offeringId?: string; q?: string }) {
    return this.community.threads(u, q);
  }
  @Post('discussions')
  @Throttle(limit(10))
  @ApiZodBody(threadSchema)
  createThread(@CurrentUser() u: AuthUser, @ZBody(threadSchema) b: z.infer<typeof threadSchema>) {
    return this.community.createThread(u, b);
  }
  @Get('discussions/:id')
  thread(@CurrentUser() u: AuthUser, @Param('id', id) tid: string) {
    return this.community.thread(u, tid);
  }
  @Post('discussions/:id/posts')
  @Throttle(limit(20))
  reply(@CurrentUser() u: AuthUser, @Param('id', id) tid: string, @ZBody(postSchema) b: z.infer<typeof postSchema>) {
    return this.community.reply(u, tid, b.body);
  }
  @Post('discussions/:id/moderate')
  @HttpCode(200)
  moderateThread(@CurrentUser() u: AuthUser, @Param('id', id) tid: string, @ZBody(z.object({ action: z.enum(['pin', 'unpin', 'lock', 'unlock', 'hide', 'unhide']) })) b: { action: 'pin' | 'unpin' | 'lock' | 'unlock' | 'hide' | 'unhide' }) {
    return this.community.moderateThread(u, tid, b.action);
  }
  @Post('discussions/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', id) tid: string, @ZBody(z.object({ postId: z.string().uuid().nullable() })) b: { postId: string | null }) {
    return this.community.accept(u, tid, b.postId);
  }
  @Post('discussions/:id/report')
  @HttpCode(200)
  reportThread(@CurrentUser() u: AuthUser, @Param('id', id) tid: string) {
    return this.community.reportThread(u, tid);
  }
  @Post('discussion-posts/:id/:action')
  @HttpCode(200)
  moderatePost(@CurrentUser() u: AuthUser, @Param('id', id) pid: string, @Param('action') action: string) {
    const a = z.enum(['hide', 'unhide', 'report', 'delete']).parse(action);
    return this.community.moderatePost(u, pid, a);
  }

  // Reviews
  @Get('offerings/:id/reviews')
  reviews(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.community.reviews(u, oid);
  }
  @Put('offerings/:id/reviews/me')
  @ApiZodBody(reviewSchema)
  review(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(reviewSchema) b: z.infer<typeof reviewSchema>) {
    return this.community.upsertReview(u, oid, b);
  }
  @Patch('reviews/:id')
  moderateReview(@CurrentUser() u: AuthUser, @Param('id', id) rid: string, @ZBody(z.object({ status: z.enum(['VISIBLE', 'HIDDEN']) })) b: { status: 'VISIBLE' | 'HIDDEN' }) {
    return this.community.moderateReview(u, rid, b.status);
  }

  // Certificates
  @Get('offerings/:id/certificate')
  certStatus(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.community.certificateStatus(u, oid);
  }
  @Post('offerings/:id/certificate')
  @HttpCode(200)
  issue(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.community.issueCertificate(u, oid);
  }
  @Get('me/certificates')
  myCerts(@CurrentUser() u: AuthUser) {
    return this.community.myCertificates(u);
  }
  @Get('certificates/:id/pdf')
  async pdf(@CurrentUser() u: AuthUser, @Param('id', id) cid: string, @Res() res: Response) {
    const { filename, buffer } = await this.community.certificatePdf(u, cid);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }
  @Post('certificates/:id/revoke')
  @HttpCode(200)
  revoke(@CurrentUser() u: AuthUser, @Param('id', id) cid: string, @ZBody(z.object({ reason: z.string().trim().min(5).max(500), reissue: z.boolean().default(false) })) b: { reason: string; reissue: boolean }) {
    return this.community.revokeCertificate(u, cid, b.reason, b.reissue);
  }
  @Public()
  @Throttle(limit(30))
  @Get('public/certificates/:serial')
  verify(@Param('serial') serial: string) {
    return this.community.verify(z.string().trim().max(40).parse(serial));
  }
}
