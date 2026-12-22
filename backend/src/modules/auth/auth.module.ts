import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

// Forgot password and phone checks by SMS code are in the otp module; PIN
// and fingerprint login on staff devices are in the pin-login module.
@Module({
  imports: [DevicesModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
