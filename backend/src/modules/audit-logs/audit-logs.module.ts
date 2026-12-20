import { Global, Module } from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service.js';

// Next: GET /audit-logs for the Super Admin (filter by actor, entity, date).
@Global()
@Module({
  providers: [AuditLogsService],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}
