import { Module } from '@nestjs/common';
import { ActivitiesController } from './activities.controller';
import { CommunicationService } from './communication.service';
import { CommunityService } from './community.service';

@Module({ controllers: [ActivitiesController], providers: [CommunicationService, CommunityService], exports: [CommunicationService, CommunityService] })
export class ActivitiesModule {}
