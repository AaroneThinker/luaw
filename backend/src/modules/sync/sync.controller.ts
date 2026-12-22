import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  SyncLogsQueryDto,
  SyncPushDto,
  SyncSaversQueryDto,
} from './dto/sync.dto.js';
import { SyncService } from './sync.service.js';

@ApiTags('sync')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /**
   * Send the device's offline queue. Always 200 when the batch itself is
   * valid; each item says whether it was ACCEPTED, DUPLICATE, REJECTED or
   * should be sent again (RETRY).
   */
  @Post()
  @HttpCode(200)
  push(@Body() dto: SyncPushDto, @CurrentUser() user: AuthUser) {
    return this.sync.push(dto, user);
  }

  /** Savers to keep on the device for offline search and card lookup. */
  @Get('savers')
  savers(@Query() query: SyncSaversQueryDto, @CurrentUser() user: AuthUser) {
    return this.sync.saversForDevice(query, user);
  }

  /** Sync history, newest first. Admins see only their own. */
  @Get('logs')
  logs(@Query() query: SyncLogsQueryDto, @CurrentUser() user: AuthUser) {
    return this.sync.logs(query, user);
  }
}
