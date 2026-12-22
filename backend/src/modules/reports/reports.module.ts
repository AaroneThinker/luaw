import { Module } from '@nestjs/common';
import { CashHandoversModule } from '../cash-handovers/cash-handovers.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import {
  MyStatementsController,
  ReportsController,
} from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { StatementSender } from './statement-sender.service.js';
import { StatementsService } from './statements.service.js';

/**
 * Reports: savings totals per currency, pending approvals, collections and
 * withdrawals by day, collections per Admin, end-of-day differences, the
 * collection map, and monthly account statements (JSON or PDF), sent to
 * every saver on the 1st as an SMS summary and app notice. The audit log is
 * read from /audit-logs.
 */
@Module({
  imports: [CashHandoversModule, NotificationsModule],
  controllers: [MyStatementsController, ReportsController],
  providers: [ReportsService, StatementsService, StatementSender],
})
export class ReportsModule {}
