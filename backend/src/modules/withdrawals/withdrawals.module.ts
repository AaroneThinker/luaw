import { Module } from '@nestjs/common';
import { CashHandoversModule } from '../cash-handovers/cash-handovers.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import {
  MyWithdrawalsController,
  WithdrawalsController,
} from './withdrawals.controller.js';
import { WithdrawalsService } from './withdrawals.service.js';

/**
 * Withdrawals: a saver asks from the app (never more than they can still
 * ask for); an Admin or the Super Admin approves it and records the payout,
 * which posts a WITHDRAWAL debit (never more than the balance) and tells the
 * saver the new balance. Payouts are cash at the office, against a code
 * sent to the saver's phone. Cash an Admin pays out comes out of their cash
 * in hand. Staff can also ask for a saver without the app.
 *
 * Next: withdrawal limits.
 */
@Module({
  imports: [CashHandoversModule, DevicesModule, NotificationsModule, OtpModule],
  controllers: [MyWithdrawalsController, WithdrawalsController],
  providers: [WithdrawalsService],
})
export class WithdrawalsModule {}
