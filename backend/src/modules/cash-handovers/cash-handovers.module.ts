import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BankAccountsController } from './bank-accounts.controller.js';
import { BankAccountsService } from './bank-accounts.service.js';
import {
  CashHandoversController,
  CashInHandController,
  DayEndController,
} from './cash-handovers.controller.js';
import { CashHandoversService } from './cash-handovers.service.js';
import { CashInHandService } from './cash-in-hand.service.js';
import { DayEndService } from './day-end.service.js';

/**
 * Cash reconciliation. An Admin's cash in hand is worked out from the
 * records (collections not rejected, minus handovers not flagged) and never
 * stored. Admins hand cash over at the office or bank it; the Super Admin
 * confirms or flags each handover. At the end of the day the Admin declares
 * the cash they counted, and the Super Admin reconciles or flags the
 * difference. Also: the bank accounts Admins deposit into.
 *
 * Next: whether cash withdrawals paid out in the field come out of the
 * Admin's cash in hand (withdrawals module).
 */
@Module({
  imports: [DevicesModule, NotificationsModule],
  controllers: [
    CashHandoversController,
    CashInHandController,
    DayEndController,
    BankAccountsController,
  ],
  providers: [
    CashInHandService,
    CashHandoversService,
    DayEndService,
    BankAccountsService,
  ],
  exports: [CashInHandService],
})
export class CashHandoversModule {}
