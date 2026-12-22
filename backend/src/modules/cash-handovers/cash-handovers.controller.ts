import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { CashHandoversService } from './cash-handovers.service.js';
import { CashInHandService } from './cash-in-hand.service.js';
import { DayEndService } from './day-end.service.js';
import {
  AgentQueryDto,
  ConfirmHandoverDto,
  DayEndQueryDto,
  FlagDto,
  ListHandoversQueryDto,
  ReconcileDto,
  RecordHandoverDto,
  SubmitDayEndDto,
} from './dto/cash.dto.js';

const id = new ParseUUIDPipe();

@ApiTags('cash-handovers')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('cash-handovers')
export class CashHandoversController {
  constructor(private readonly handovers: CashHandoversService) {}

  /** Hand over or bank collected cash. Safe to retry with the same idempotency key. */
  @Post()
  record(@Body() dto: RecordHandoverDto, @CurrentUser() user: AuthUser) {
    return this.handovers.record(dto, user);
  }

  /** Handovers, newest first. Admins see only their own. */
  @Get()
  list(@Query() query: ListHandoversQueryDto, @CurrentUser() user: AuthUser) {
    return this.handovers.list(query, user);
  }

  @Get(':id')
  get(@Param('id', id) handoverId: string, @CurrentUser() user: AuthUser) {
    return this.handovers.get(handoverId, user);
  }

  /** The cash arrived (or the bank statement shows it). */
  @Roles('SUPER_ADMIN')
  @Post(':id/confirm')
  @HttpCode(200)
  confirm(
    @Param('id', id) handoverId: string,
    @Body() dto: ConfirmHandoverDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.handovers.confirm(handoverId, dto.note, user);
  }

  /** Something is wrong; the cash counts as still with the Admin until confirmed. */
  @Roles('SUPER_ADMIN')
  @Post(':id/flag')
  @HttpCode(200)
  flag(
    @Param('id', id) handoverId: string,
    @Body() dto: FlagDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.handovers.flag(handoverId, dto.note, user);
  }
}

@ApiTags('cash-handovers')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('cash-in-hand')
export class CashInHandController {
  constructor(private readonly cash: CashInHandService) {}

  /** Cash each Admin holds now, per currency. Admins get only their own. */
  @Get()
  overview(@Query() query: AgentQueryDto, @CurrentUser() user: AuthUser) {
    return this.cash.overview(user, query.agentId);
  }
}

@ApiTags('cash-handovers')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('day-end')
export class DayEndController {
  constructor(private readonly dayEnd: DayEndService) {}

  /** The Admin declares the cash they counted. Can be resent until reconciled. */
  @Roles('ADMIN')
  @Post()
  @HttpCode(200)
  submit(@Body() dto: SubmitDayEndDto, @CurrentUser() user: AuthUser) {
    return this.dayEnd.submit(dto, user);
  }

  /** One business day per Admin and currency: expected, declared, difference. */
  @Get()
  view(@Query() query: DayEndQueryDto, @CurrentUser() user: AuthUser) {
    return this.dayEnd.view(query, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/reconcile')
  @HttpCode(200)
  reconcile(
    @Param('id', id) summaryId: string,
    @Body() dto: ReconcileDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dayEnd.reconcile(summaryId, dto.note, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/flag')
  @HttpCode(200)
  flag(
    @Param('id', id) summaryId: string,
    @Body() dto: FlagDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dayEnd.flag(summaryId, dto.note, user);
  }
}
