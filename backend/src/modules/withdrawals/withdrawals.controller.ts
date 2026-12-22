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
import {
  ListWithdrawalsQueryDto,
  MyWithdrawalsQueryDto,
  PayOutDto,
  RejectWithdrawalDto,
  RequestWithdrawalDto,
} from './dto/withdrawal.dto.js';
import { WithdrawalsService } from './withdrawals.service.js';

const id = new ParseUUIDPipe();

/** The saver's own requests. The saver always comes from the token. */
@ApiTags('withdrawals')
@ApiBearerAuth()
@Roles('SAVER')
@Controller('withdrawals/me')
export class MyWithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}

  /** Ask to withdraw from one of your accounts. */
  @Post()
  request(@Body() dto: RequestWithdrawalDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.request(dto, user);
  }

  @Get()
  list(@Query() query: MyWithdrawalsQueryDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.listMine(query, user);
  }

  @Get(':id')
  get(@Param('id', id) withdrawalId: string, @CurrentUser() user: AuthUser) {
    return this.withdrawals.getMine(withdrawalId, user);
  }

  /** Call off a request that hasn't been paid out. */
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', id) withdrawalId: string, @CurrentUser() user: AuthUser) {
    return this.withdrawals.cancel(withdrawalId, user);
  }
}

@ApiTags('withdrawals')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('withdrawals')
export class WithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}

  /**
   * Ask on behalf of a saver without the app. The saver is told by SMS at
   * once; someone else must approve or pay it out.
   */
  @Post()
  requestForSaver(
    @Body() dto: RequestWithdrawalDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.withdrawals.requestForSaver(dto, user);
  }

  /** Requests, newest first; ?status=PENDING for the ones to review. */
  @Get()
  list(@Query() query: ListWithdrawalsQueryDto) {
    return this.withdrawals.list(query);
  }

  @Get(':id')
  get(@Param('id', id) withdrawalId: string) {
    return this.withdrawals.get(withdrawalId);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Param('id', id) withdrawalId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.withdrawals.approve(withdrawalId, user);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', id) withdrawalId: string,
    @Body() dto: RejectWithdrawalDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.withdrawals.reject(withdrawalId, dto.reason, user);
  }

  /**
   * Text the saver a code to give at the office when they collect the cash.
   * Not by whoever asked for the saver.
   */
  @Post(':id/payout-code')
  @HttpCode(200)
  sendPayoutCode(
    @Param('id', id) withdrawalId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.withdrawals.sendPayoutCode(withdrawalId, user);
  }

  /**
   * Record that the cash was handed over, with the saver's code (the Super
   * Admin may give a reason instead). Posts the debit and tells the saver.
   * Approves a pending request too. At the office only, from the web app:
   * refused from a phone or POS terminal (403).
   */
  @Post(':id/pay')
  @HttpCode(200)
  pay(
    @Param('id', id) withdrawalId: string,
    @Body() dto: PayOutDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.withdrawals.payOut(withdrawalId, dto, user);
  }
}
