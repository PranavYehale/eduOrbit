import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module';
import { AssignmentsModule } from '../assignments/assignments.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({ imports: [ActivitiesModule, AssignmentsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
