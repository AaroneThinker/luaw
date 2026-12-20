import { Global, Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

// Next: GET /transactions (history per account, filters), reversal requests
// that the Super Admin approves.
@Global()
@Module({
  providers: [LedgerService],
  exports: [LedgerService],
})
export class TransactionsModule {}
