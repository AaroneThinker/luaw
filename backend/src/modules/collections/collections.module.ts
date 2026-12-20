import { Module } from '@nestjs/common';

/**
 * Collections: Admin records cash collected in the field (amount, currency,
 * GPS, device, idempotency key), posts a CREDIT ledger entry, enforces collection
 * limits, returns a receipt and notifies the saver. Not built yet.
 */
@Module({})
export class CollectionsModule {}
