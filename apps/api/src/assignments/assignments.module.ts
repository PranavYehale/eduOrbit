import { Module } from '@nestjs/common';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { EvaluationsService } from './evaluations.service';
import { AssignmentExportService } from './export.service';
import { SubmissionsService } from './submissions.service';

@Module({
  controllers: [AssignmentsController],
  providers: [AssignmentsService, SubmissionsService, EvaluationsService, AssignmentExportService],
  exports: [AssignmentsService, SubmissionsService, EvaluationsService],
})
export class AssignmentsModule {}
