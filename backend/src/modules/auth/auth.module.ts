import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

// Next: OTP (SMS) for phone verification and forgot password, PIN login for Admins.
@Module({
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
