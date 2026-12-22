import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { BankAccountsService } from './bank-accounts.service.js';
import {
  BankAccountQueryDto,
  CreateBankAccountDto,
  UpdateBankAccountDto,
} from './dto/cash.dto.js';

@ApiTags('bank-accounts')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('bank-accounts')
export class BankAccountsController {
  constructor(private readonly bankAccounts: BankAccountsService) {}

  /** Bank accounts to deposit cash into. Admins see only active ones. */
  @Get()
  list(@Query() query: BankAccountQueryDto, @CurrentUser() user: AuthUser) {
    return this.bankAccounts.list(user, query.currency);
  }

  @Roles('SUPER_ADMIN')
  @Post()
  create(@Body() dto: CreateBankAccountDto, @CurrentUser() user: AuthUser) {
    return this.bankAccounts.create(dto, user);
  }

  /** Change details, or set isActive false to hide it from Admins. */
  @Roles('SUPER_ADMIN')
  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBankAccountDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bankAccounts.update(id, dto, user);
  }
}
