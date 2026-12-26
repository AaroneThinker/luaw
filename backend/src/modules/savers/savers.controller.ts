import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  CreateSaverDto,
  LinkCardDto,
  ListSaversQueryDto,
  LookupSaverQueryDto,
  OpenAccountDto,
  RejectSaverDto,
  SelfRegisterDto,
} from './dto/saver.dto.js';
import { SaversService } from './savers.service.js';

const id = new ParseUUIDPipe();

@ApiTags('savers')
@Controller('savers')
export class SaversController {
  constructor(private readonly savers: SaversService) {}

  /** Self-registration from the mobile app. Stays PENDING until approved. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  selfRegister(@Body() dto: SelfRegisterDto, @Ip() ip: string) {
    return this.savers.selfRegister(dto, ip);
  }

  /** Register a saver from the web portal or in the field. Active straight away. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post()
  register(@Body() dto: CreateSaverDto, @CurrentUser() user: AuthUser) {
    return this.savers.register(dto, user);
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get()
  list(@Query() query: ListSaversQueryDto) {
    return this.savers.list(query);
  }

  /** Find a saver from a scanned QR code, tapped NFC card, or typed customer/account number. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get('lookup')
  lookup(@Query() query: LookupSaverQueryDto) {
    return this.savers.lookup(query.code);
  }

  /**
   * The signed-in saver's card: name, customer number and the QR code value
   * the app shows for a collector to scan. Declared before `:id`.
   */
  @ApiBearerAuth()
  @Roles('SAVER')
  @Get('me')
  myCard(@CurrentUser() user: AuthUser) {
    return this.savers.card(user.id);
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get(':id')
  detail(@Param('id', id) saverId: string) {
    return this.savers.detail(saverId);
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', id) saverId: string, @CurrentUser() user: AuthUser) {
    return this.savers.approve(saverId, user);
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', id) saverId: string,
    @Body() dto: RejectSaverDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.savers.reject(saverId, dto.reason, user);
  }

  /** Open a savings account in another currency. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post(':id/accounts')
  openAccount(
    @Param('id', id) saverId: string,
    @Body() dto: OpenAccountDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.savers.openAccount(saverId, dto.currencyCode, user);
  }

  /** Link a new NFC savings card, replacing any old one. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Put(':id/nfc-card')
  linkCard(
    @Param('id', id) saverId: string,
    @Body() dto: LinkCardDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.savers.linkCard(saverId, dto.nfcCardUid, user);
  }
}
