import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  ListReversalsQueryDto,
  RejectReversalDto,
  RequestReversalDto,
} from './dto/reversal.dto.js';
import { ReversalsService } from './reversals.service.js';

const id = new ParseUUIDPipe();

@ApiTags('reversals')
@ApiBearerAuth()
@Controller('reversals')
export class ReversalsController {
  constructor(private readonly reversals: ReversalsService) {}

  /**
   * Reverse a collection or payout by its receipt number. An Admin's request
   * (own entries only) waits for the Super Admin; the Super Admin's applies at once.
   */
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post()
  request(
    @Body() dto: RequestReversalDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.reversals.request(dto, user, ip);
  }

  /** Newest first; ?status=PENDING for the Super Admin's queue. */
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get()
  list(@Query() query: ListReversalsQueryDto, @CurrentUser() user: AuthUser) {
    return this.reversals.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get(':id')
  get(@Param('id', id) reversalId: string, @CurrentUser() user: AuthUser) {
    return this.reversals.get(reversalId, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Param('id', id) reversalId: string,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.reversals.approve(reversalId, user, ip);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', id) reversalId: string,
    @Body() dto: RejectReversalDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.reversals.reject(reversalId, dto.reason, user, ip);
  }
}
