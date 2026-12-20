import { Module } from '@nestjs/common';

/**
 * Sync: batch endpoint for the mobile app's offline queue. Each record carries
 * an idempotency key so retries never save it twice. Not built yet.
 */
@Module({})
export class SyncModule {}
