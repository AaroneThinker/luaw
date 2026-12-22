import { Global, Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

// Reversal requests are in the reversals module.
@Global()
@Module({
  providers: [LedgerService],
  exports: [LedgerService],
})
export class TransactionsModule {}
