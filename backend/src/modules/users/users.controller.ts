import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowTemporaryPassword } from '../../common/decorators/allow-temporary-password.decorator.js';
import { AllowWithoutPin } from '../../common/decorators/allow-without-pin.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  ChangePasswordDto,
  CreateAdminDto,
  ListStaffQueryDto,
  StatusReasonDto,
  UpdateAdminDto,
} from './dto/user.dto.js';
import { UsersService } from './users.service.js';

const id = new ParseUUIDPipe();

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Change your own password (any role). Returns a new token pair; other sessions end. */
  @AllowTemporaryPassword()
  @AllowWithoutPin()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/password')
  @HttpCode(200)
  changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.changeOwnPassword(dto, user);
  }

  /** Staff, A to Z; ?role=&status=&q=. */
  @Roles('SUPER_ADMIN')
  @Get()
  list(@Query() query: ListStaffQueryDto) {
    return this.users.list(query);
  }

  /** Add an Admin. The temporary password is in the response only this once. */
  @Roles('SUPER_ADMIN')
  @Post()
  create(@Body() dto: CreateAdminDto, @CurrentUser() user: AuthUser) {
    return this.users.createAdmin(dto, user);
  }

  /** One staff member, with devices and cash in hand. */
  @Roles('SUPER_ADMIN')
  @Get(':id')
  get(@Param('id', id) userId: string) {
    return this.users.get(userId);
  }

  @Roles('SUPER_ADMIN')
  @Patch(':id')
  update(
    @Param('id', id) userId: string,
    @Body() dto: UpdateAdminDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.updateAdmin(userId, dto, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/suspend')
  @HttpCode(200)
  suspend(
    @Param('id', id) userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.suspend(userId, dto.reason, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(@Param('id', id) userId: string, @CurrentUser() user: AuthUser) {
    return this.users.reactivate(userId, user);
  }

  /** Deletes the Admin from use for good; their records stay. */
  @Roles('SUPER_ADMIN')
  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(
    @Param('id', id) userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.deactivate(userId, dto.reason, user);
  }

  /** New temporary password (in the response only this once); ends their sessions. */
  @Roles('SUPER_ADMIN')
  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @Param('id', id) userId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.resetPassword(userId, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/unlock')
  @HttpCode(200)
  unlock(@Param('id', id) userId: string, @CurrentUser() user: AuthUser) {
    return this.users.unlock(userId, user);
  }
}
