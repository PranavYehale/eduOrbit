import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { quizAnswerSchema, quizSchema } from '@eduorbit/shared';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { limit } from '../common/throttle';
import { ApiZodBody, ZBody } from '../common/zod';
import { QuizzesService } from './quizzes.service';

const id = new ParseUUIDPipe();

@ApiTags('quizzes')
@Controller()
export class QuizzesController {
  constructor(private readonly svc: QuizzesService) {}

  @Get('offerings/:id/quizzes')
  list(@CurrentUser() u: AuthUser, @Param('id', id) oid: string) {
    return this.svc.listForOffering(u, oid);
  }
  @Get('me/quizzes')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.myQuizzes(u);
  }
  @Post('offerings/:id/quizzes')
  @ApiZodBody(quizSchema)
  create(@CurrentUser() u: AuthUser, @Param('id', id) oid: string, @ZBody(quizSchema) b: z.infer<typeof quizSchema>) {
    return this.svc.create(u, oid, b);
  }
  @Get('quizzes/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.get(u, qid);
  }
  @Put('quizzes/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', id) qid: string, @ZBody(quizSchema) b: z.infer<typeof quizSchema>) {
    return this.svc.update(u, qid, b);
  }
  @Post('quizzes/:id/publish')
  @HttpCode(200)
  publish(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.setStatus(u, qid, 'PUBLISHED');
  }
  @Post('quizzes/:id/close')
  @HttpCode(200)
  close(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.setStatus(u, qid, 'CLOSED');
  }
  @Post('quizzes/:id/release-results')
  @HttpCode(200)
  release(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.releaseResults(u, qid);
  }
  @Get('quizzes/:id/results')
  results(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.results(u, qid);
  }
  @Post('quizzes/:id/attempts')
  @HttpCode(200)
  start(@CurrentUser() u: AuthUser, @Param('id', id) qid: string) {
    return this.svc.start(u, qid);
  }
  @Get('quiz-attempts/:id')
  attempt(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.svc.attempt(u, aid);
  }
  @Put('quiz-attempts/:id/answers')
  @Throttle(limit(300))
  @ApiZodBody(quizAnswerSchema)
  save(@CurrentUser() u: AuthUser, @Param('id', id) aid: string, @ZBody(quizAnswerSchema) b: z.infer<typeof quizAnswerSchema>) {
    return this.svc.saveAnswer(u, aid, b);
  }
  @Post('quiz-attempts/:id/focus-loss')
  @HttpCode(200)
  focus(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.svc.focusLoss(u, aid);
  }
  @Post('quiz-attempts/:id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', id) aid: string) {
    return this.svc.submit(u, aid);
  }
}
