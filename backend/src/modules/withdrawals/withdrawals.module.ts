import { Module } from '@nestjs/common';

/**
 * Withdrawals: saver requests, Admin approves and records the payout, which posts
 * a DEBIT ledger entry (never more than the balance). Not built yet.
 */
@Module({})
export class WithdrawalsModule {}
