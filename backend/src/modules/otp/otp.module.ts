import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import {
  MyPhoneVerificationController,
  PasswordResetController,
  SaverPhoneVerificationController,
  SignUpPhoneVerificationController,
} from './otp.controller.js';
import { OtpService } from './otp.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/**
 * One-time codes by SMS: confirming phone numbers (own, a saver's in the
 * field, or a sign-up's) and forgot password. Codes go out through the
 * notifications outbox.
 */
@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [
    PasswordResetController,
    MyPhoneVerificationController,
    SaverPhoneVerificationController,
    SignUpPhoneVerificationController,
  ],
  providers: [OtpService, PasswordResetService, PhoneVerificationService],
  exports: [OtpService],
})
export class OtpModule {}
