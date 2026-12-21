import { Module } from '@nestjs/common';
import { CollectionsModule } from '../collections/collections.module.js';
import { SaversModule } from '../savers/savers.module.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

/**
 * Sync: the mobile app's offline queue. POST /sync takes a batch of saver
 * registrations and collections, saves each on its own through the same
 * services as online requests (idempotency keys make resending safe), and
 * reports each one's outcome. GET /sync/savers gives the device what it
 * needs to work offline. Outcomes are kept in sync_logs.
 */
@Module({
  imports: [SaversModule, CollectionsModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
