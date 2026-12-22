import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { SaversController } from './savers.controller.js';
import { SaversService } from './savers.service.js';

/**
 * Savers: registration by Admins (web portal and in the field, offline-safe)
 * and by savers themselves (approved by an Admin), search, card lookup,
 * extra currency accounts, NFC card links.
 *
 * Savers are open to every Admin: any Admin can find and serve any saver.
 *
 * Phone checks by SMS code are in the otp module. Next: photo and ID
 * uploads (needs file storage).
 */
@Module({
  imports: [AccountsModule, DevicesModule, NotificationsModule, OtpModule],
  controllers: [SaversController],
  providers: [SaversService],
  exports: [SaversService],
})
export class SaversModule {}
