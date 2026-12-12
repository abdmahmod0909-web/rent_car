import { Global, Module } from '@nestjs/common';
import { SmsService } from '../auth/sms.service';
import { FcmService } from './fcm.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, FcmService, SmsService],
  exports: [NotificationsService, SmsService],
})
export class NotificationsModule {}
