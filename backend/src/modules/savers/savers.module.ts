import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SaversController } from './savers.controller.js';
import { SaversService } from './savers.service.js';

/**
 * Savers: registration by Admins (web portal and in the field, offline-safe)
 * and by savers themselves (approved by an Admin), search, card lookup,
 * extra currency accounts, NFC card links.
 *
 * Next: SMS OTP phone check (needs the SMS gateway), photo and ID uploads
 * (needs file storage), limiting Admins to their assigned savers (needs
 * the assignments module).
 */
@Module({
  imports: [AccountsModule, DevicesModule, NotificationsModule],
  controllers: [SaversController],
  providers: [SaversService],
  exports: [SaversService],
})
export class SaversModule {}
