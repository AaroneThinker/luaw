import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReversalsController } from './reversals.controller.js';
import { ReversalsService } from './reversals.service.js';

/** Corrections: reversal entries for collections and payouts. */
@Module({
  imports: [NotificationsModule],
  controllers: [ReversalsController],
  providers: [ReversalsService],
})
export class ReversalsModule {}
