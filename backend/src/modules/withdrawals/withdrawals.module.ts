import { Module } from '@nestjs/common';
import { CashHandoversModule } from '../cash-handovers/cash-handovers.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import {
  MyWithdrawalsController,
  WithdrawalsController,
} from './withdrawals.controller.js';
import { WithdrawalsService } from './withdrawals.service.js';

/**
 * Withdrawals: a saver asks from the app (never more than they can still
 * ask for); an Admin or the Super Admin approves it and records the payout,
 * which posts a WITHDRAWAL debit (never more than the balance) and tells the
 * saver the new balance. Cash an Admin pays out comes out of their cash in
 * hand.
 *
 * Next: requests made by an Admin for a saver without the app, a check that
 * the right person collects the cash (OTP to the saver's phone), withdrawal
 * limits, and limiting Admins to their assigned savers.
 */
@Module({
  imports: [CashHandoversModule, DevicesModule, NotificationsModule],
  controllers: [MyWithdrawalsController, WithdrawalsController],
  providers: [WithdrawalsService],
})
export class WithdrawalsModule {}
