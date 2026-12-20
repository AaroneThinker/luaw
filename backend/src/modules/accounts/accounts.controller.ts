import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { AccountsService } from './accounts.service.js';

/**
 * Self-service reads for the signed-in user (saver web portal and mobile app).
 * The owner always comes from the token, never from the request.
 */
@ApiTags('accounts')
@ApiBearerAuth()
@Controller('accounts/me')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  /** Own accounts with balances per currency. */
  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.accounts.forOwner(user.id);
  }

  /** Own transaction history for one account, newest first. */
  @Get(':accountId/transactions')
  history(
    @CurrentUser() user: AuthUser,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() page: PageQueryDto,
  ) {
    return this.accounts.history(user.id, accountId, page.cursor, page.limit);
  }
}
