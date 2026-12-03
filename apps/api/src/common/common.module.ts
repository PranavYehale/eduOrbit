import { Global, Module } from '@nestjs/common';
import { SessionService } from '../auth/session.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AccessService } from './access.service';
import { AuditService } from './audit.service';

@Global()
@Module({
  providers: [AuditService, AccessService, SessionService, NotificationsService],
  exports: [AuditService, AccessService, SessionService, NotificationsService],
})
export class CommonModule {}
