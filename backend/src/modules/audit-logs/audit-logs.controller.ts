import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditLogsService } from './audit-logs.service.js';
import { AuditLogQueryDto } from './dto/audit-log-query.dto.js';

/** The full audit trail: who did what, when, on which device and where. */
@ApiTags('audit-logs')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly audit: AuditLogsService) {}

  /** Newest first; filter by who, what, which record and when. */
  @Get()
  list(@Query() query: AuditLogQueryDto) {
    return this.audit.list(query);
  }
}
