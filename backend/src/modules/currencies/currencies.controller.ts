import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { CurrenciesService } from './currencies.service.js';
import { CreateCurrencyDto, UpdateCurrencyDto } from './dto/currency.dto.js';

@ApiTags('currencies')
@ApiBearerAuth()
@Controller('currencies')
export class CurrenciesController {
  constructor(private readonly currencies: CurrenciesService) {}

  @Get()
  @ApiQuery({
    name: 'all',
    required: false,
    description: 'Super Admin only: include inactive',
  })
  list(@CurrentUser() user: AuthUser, @Query('all') all?: string) {
    return this.currencies.list(all === 'true' && user.role === 'SUPER_ADMIN');
  }

  /** Signing up: the active currencies, for anyone. */
  @Public()
  @Get('public')
  listPublic() {
    return this.currencies.listPublic();
  }

  @Roles('SUPER_ADMIN')
  @Post()
  create(@Body() dto: CreateCurrencyDto, @CurrentUser() user: AuthUser) {
    return this.currencies.create(dto, user.id);
  }

  @Roles('SUPER_ADMIN')
  @Patch(':code')
  update(
    @Param('code') code: string,
    @Body() dto: UpdateCurrencyDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.currencies.update(code.toUpperCase(), dto, user.id);
  }
}
