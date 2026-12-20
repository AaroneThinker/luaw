import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Notifications. Built: the in-app inbox (GET /notifications/me, mark read).
 * Next: FCM push (firebase-admin), SMS (Africa's Talking) for OTPs and
 * receipts, sent from BullMQ jobs.
 */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
