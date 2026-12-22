import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { PinLoginController } from './pin-login.controller.js';
import { PinLoginService } from './pin-login.service.js';

/** PIN and fingerprint / Face ID login for staff on their linked devices. */
@Module({
  imports: [AuthModule, DevicesModule],
  controllers: [PinLoginController],
  providers: [PinLoginService],
})
export class PinLoginModule {}
