import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CashHandoversModule } from '../cash-handovers/cash-handovers.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

/**
 * Users: the Super Admin adds, edits, suspends, reactivates and deactivates
 * Admin accounts, resets their passwords (temporary, changed at first
 * login) and unlocks them. Nothing is deleted. Everyone changes their own
 * password here.
 *
 * Next: forgot password by SMS or email OTP, an app PIN for Admins, Super
 * Admin accounts.
 */
@Module({
  imports: [AuthModule, CashHandoversModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
