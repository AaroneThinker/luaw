import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { SaverPhotosController } from './saver-photos.controller.js';
import { SaverPhotosService } from './saver-photos.service.js';
import { SaversController } from './savers.controller.js';
import { SaversService } from './savers.service.js';

/**
 * Savers: registration by Admins (web portal and in the field, offline-safe)
 * and by savers themselves (approved by an Admin), search, card lookup,
 * extra currency accounts, NFC card links.
 *
 * Savers are open to every Admin: any Admin can find and serve any saver.
 *
 * Photos and national ID images are kept in file storage and served only
 * to staff and the saver. Phone checks by SMS code are in the otp module.
 */
@Module({
  imports: [AccountsModule, DevicesModule, NotificationsModule, OtpModule],
  // SaversController first: its fixed routes (e.g. PUT :id/nfc-card) must
  // win over the photo routes' :id/:kind.
  controllers: [SaversController, SaverPhotosController],
  providers: [SaversService, SaverPhotosService],
  exports: [SaversService],
})
export class SaversModule {}
