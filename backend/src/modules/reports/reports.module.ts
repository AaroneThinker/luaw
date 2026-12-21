import { Module } from '@nestjs/common';
import { CashHandoversModule } from '../cash-handovers/cash-handovers.module.js';
import {
  MyStatementsController,
  ReportsController,
} from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { StatementsService } from './statements.service.js';

/**
 * Reports: savings totals per currency, pending approvals, collections and
 * withdrawals by day, collections per Admin, end-of-day differences, the
 * collection map, and monthly account statements (JSON or PDF). The audit
 * log is read from /audit-logs.
 */
@Module({
  imports: [CashHandoversModule],
  controllers: [MyStatementsController, ReportsController],
  providers: [ReportsService, StatementsService],
})
export class ReportsModule {}
