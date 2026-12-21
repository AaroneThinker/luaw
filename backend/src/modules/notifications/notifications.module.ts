import { Module } from '@nestjs/common';
import { AnnouncementsService } from './announcements.service.js';
import { NotificationSender } from './notification-sender.service.js';
import {
  AnnouncementsController,
  DeliveriesController,
  NotificationsController,
} from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { FcmPushProvider, PushProvider } from './providers/push.provider.js';
import {
  AfricasTalkingSmsProvider,
  SmsProvider,
} from './providers/sms.provider.js';

/**
 * Notifications: the in-app inbox, push (FCM) and SMS (Africa's Talking)
 * sent from a MySQL outbox, app tokens, the delivery log and announcements.
 */
@Module({
  controllers: [
    NotificationsController,
    DeliveriesController,
    AnnouncementsController,
  ],
  providers: [
    NotificationsService,
    NotificationSender,
    AnnouncementsService,
    { provide: PushProvider, useClass: FcmPushProvider },
    { provide: SmsProvider, useClass: AfricasTalkingSmsProvider },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
