import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AcademicModule } from './academic/academic.module';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/errors.filter';
import { config } from './config';
import { DbModule } from './db/db.module';
import { FilesModule } from './files/files.module';
import { HealthController } from './health.controller';
import { NotificationsController } from './notifications/notifications.controller';
import { UsersModule } from './users/users.module';
import { CoursesModule } from './courses/courses.module';
import { ContentModule } from './content/content.module';
import { ProgressModule } from './progress/progress.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { AssessmentModule } from './assessment/assessment.module';
import { QuizzesModule } from './quizzes/quizzes.module';
import { ActivitiesModule } from './activities/activities.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: config.isTest ? 100_000 : 600 }]),
    DbModule,
    CommonModule,
    FilesModule,
    AuthModule,
    UsersModule,
    AcademicModule,
    ProgressModule,
    CoursesModule,
    ContentModule,
    AssignmentsModule,
    AssessmentModule,
    QuizzesModule,
    ActivitiesModule,
    ReportsModule,
  ],
  controllers: [HealthController, NotificationsController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
