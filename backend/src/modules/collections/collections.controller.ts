import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { CollectionsService } from './collections.service.js';
import {
  ListCollectionsQueryDto,
  RecordCollectionDto,
  RejectCollectionDto,
  SetCollectionLimitDto,
} from './dto/collection.dto.js';

const id = new ParseUUIDPipe();

@ApiTags('collections')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  /** Record cash collected from a saver. Returns the receipt. Safe to retry with the same idempotency key. */
  @Post()
  record(@Body() dto: RecordCollectionDto, @CurrentUser() user: AuthUser) {
    return this.collections.record(dto, user);
  }

  /** Collections, newest first. Admins see only their own. */
  @Get()
  list(@Query() query: ListCollectionsQueryDto, @CurrentUser() user: AuthUser) {
    return this.collections.list(query, user);
  }

  /** Collection limits per currency (Admins see the ones that apply to them). */
  @Get('limits')
  limits(@CurrentUser() user: AuthUser) {
    return this.collections.listLimits(user);
  }

  @Roles('SUPER_ADMIN')
  @Put('limits')
  setLimit(@Body() dto: SetCollectionLimitDto, @CurrentUser() user: AuthUser) {
    return this.collections.setLimit(dto, user);
  }

  /** One receipt, e.g. to reprint it. */
  @Get(':id')
  receipt(
    @Param('id', id) collectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.collections.receipt(collectionId, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Param('id', id) collectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.collections.approve(collectionId, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', id) collectionId: string,
    @Body() dto: RejectCollectionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.collections.reject(collectionId, dto.reason, user);
  }
}
