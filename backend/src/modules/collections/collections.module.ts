import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CollectionsController } from './collections.controller.js';
import { CollectionsService } from './collections.service.js';

/**
 * Collections: an Admin records cash collected in the field. Posts a CREDIT
 * ledger entry, returns a receipt with the new balance, notifies the saver,
 * and is safe to retry (idempotency key). Collections above the Admin's
 * limits wait for the Super Admin. Also: lists, receipt reprints, limits.
 *
 * Next: push/SMS receipts (notifications module), the offline /sync
 * endpoint, reversal requests (transactions module), cash in hand
 * (cash-handovers module), limiting Admins to their assigned savers.
 */
@Module({
  imports: [DevicesModule, NotificationsModule],
  controllers: [CollectionsController],
  providers: [CollectionsService],
  exports: [CollectionsService],
})
export class CollectionsModule {}
