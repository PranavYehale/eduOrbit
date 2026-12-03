import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { assignEvaluatorSchema, assignmentSchema, evaluationSchema, moderationSchema, reopenSchema, returnSubmissionSchema, saveSubmissionSchema } from '@eduorbit/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { limit } from '../common/throttle';
import { ApiZodBody, ZBody, ZQuery } from '../common/zod';
import { AssignmentsService, assignmentUpdateSchema } from './assignments.service';
import { EvaluationsService } from './evaluations.service';
import { AssignmentExportService } from './export.service';
import { SubmissionsService } from './submissions.service';

const id = new ParseUUIDPipe();

@ApiTags('assignments')
@Controller()
export class AssignmentsController {
  constructor(
    private readonly asg: AssignmentsService,
    private readonly subs: SubmissionsService,
    private readonly evals: EvaluationsService,
    private readonly exporter: AssignmentExportService,
  ) {}

  // ── Assignment authoring ──
  @Get('offerings/:id/assignments')
  list(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.asg.listForOffering(u, oid);
  }
  @Get('assignments/teaching')
  teaching(@CurrentUser() u: AuthUser) {
    return this.asg.listTeaching(u);
  }
  @Post('offerings/:id/assignments')
  @ApiZodBody(assignmentSchema)
  create(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(assignmentSchema) b: z.infer<typeof assignmentSchema>) {
    return this.asg.create(u, oid, b);
  }
  @Get('assignments/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.asg.get(u, aid);
  }
  @Patch('assignments/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(assignmentUpdateSchema) b: z.infer<typeof assignmentUpdateSchema>) {
    return this.asg.update(u, aid, b);
  }
  @Delete('assignments/:id')
  remove(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.asg.remove(u, aid);
  }
  @Post('assignments/:id/publish')
  @HttpCode(200)
  publish(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.asg.setStatus(u, aid, 'PUBLISHED');
  }
  @Post('assignments/:id/close')
  @HttpCode(200)
  close(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.asg.setStatus(u, aid, 'CLOSED');
  }
  @Post('assignments/:id/archive')
  @HttpCode(200)
  archive(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.asg.setStatus(u, aid, 'ARCHIVED');
  }

  // ── Student submission ──
  @Get('assignments/:id/my-submission')
  mine(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.subs.mine(u, aid);
  }
  @Put('assignments/:id/my-submission/draft')
  @Throttle(limit(120))
  @ApiZodBody(saveSubmissionSchema)
  draft(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(saveSubmissionSchema) b: z.infer<typeof saveSubmissionSchema>) {
    return this.subs.saveDraft(u, aid, b);
  }
  @Post('assignments/:id/my-submission/submit')
  @HttpCode(200)
  @Throttle(limit(20))
  @ApiZodBody(saveSubmissionSchema)
  submit(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(saveSubmissionSchema) b: z.infer<typeof saveSubmissionSchema>) {
    return this.subs.submit(u, aid, b);
  }
  @Get('me/results')
  results(@CurrentUser() u: AuthUser) {
    return this.subs.myResults(u);
  }

  // ── Evaluation ──
  @Get('assignments/:id/submissions')
  submissions(
    @CurrentUser() u: AuthUser,
    @Param('id', id) aid: string,
    @ZQuery(z.object({ status: z.string().max(30).optional(), q: z.string().max(60).optional(), sort: z.enum(['roll', 'submittedAt', 'marks']).optional(), order: z.enum(['asc', 'desc']).default('asc') }))
    q: { status?: string; q?: string; sort?: string; order: 'asc' | 'desc' },
  ) {
    return this.evals.listForAssignment(u, aid, q);
  }
  @Get('assignments/:id/marks.csv')
  async marksCsv(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @Res() res: Response) {
    const { filename, csv } = await this.exporter.marksCsv(u, aid);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('﻿' + csv);
  }
  @Get('assignments/:id/submissions.zip')
  async zip(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @Res() res: Response) {
    const { filename, buffer } = await this.exporter.bulkZip(u, aid);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }
  @Post('assignments/:id/publish-marks')
  @HttpCode(200)
  publishMarks(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(z.object({ submissionIds: z.array(z.string().uuid()).max(2000).optional() })) b: { submissionIds?: string[] }) {
    return this.evals.publish(u, aid, b.submissionIds);
  }
  @Post('assignments/:id/evaluators')
  @HttpCode(200)
  @ApiZodBody(assignEvaluatorSchema)
  assign(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(assignEvaluatorSchema) b: z.infer<typeof assignEvaluatorSchema>) {
    return this.evals.assignEvaluator(u, aid, b.evaluatorId, b.submissionIds);
  }
  @Get('submissions/:id')
  detail(@CurrentUser() u: AuthUser, @Param('id', id) sid: string) {
    return this.evals.detail(u, sid);
  }
  @Put('submissions/:id/evaluation')
  @ApiZodBody(evaluationSchema)
  saveEval(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(evaluationSchema) b: z.infer<typeof evaluationSchema>) {
    return this.evals.saveDraft(u, sid, b);
  }
  @Post('submissions/:id/evaluation/submit')
  @HttpCode(200)
  submitEval(@CurrentUser() u: AuthUser, @Param('id', id) sid: string) {
    return this.evals.submit(u, sid);
  }
  @Post('submissions/:id/evaluation/moderate')
  @HttpCode(200)
  @ApiZodBody(moderationSchema)
  moderate(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(moderationSchema) b: z.infer<typeof moderationSchema>) {
    return this.evals.moderate(u, sid, b.decision, b.note ?? null);
  }
  @Post('submissions/:id/evaluation/reopen')
  @HttpCode(200)
  @ApiZodBody(reopenSchema)
  reopen(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(reopenSchema) b: z.infer<typeof reopenSchema>) {
    return this.evals.reopen(u, sid, b.reason);
  }
  @Post('submissions/:id/return')
  @HttpCode(200)
  @ApiZodBody(returnSubmissionSchema)
  returnSub(@CurrentUser() u: AuthUser, @Param('id', id) sid: string, @ZBody(returnSubmissionSchema) b: z.infer<typeof returnSubmissionSchema>) {
    return this.evals.returnForRevision(u, sid, b.note);
  }
  @Get('evaluations/my-queue')
  queue(@CurrentUser() u: AuthUser) {
    return this.evals.myQueue(u);
  }
  @Get('evaluations/moderation-queue')
  modQueue(@CurrentUser() u: AuthUser) {
    return this.evals.moderationQueue(u);
  }
}
