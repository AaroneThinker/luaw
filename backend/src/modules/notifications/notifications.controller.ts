import {
  Body,
  Controller,
  Delete,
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
import { PageQueryDto } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { AnnouncementsService } from './announcements.service.js';
import {
  CreateAnnouncementDto,
  ListDeliveriesQueryDto,
  RegisterDeviceTokenDto,
} from './dto/notification.dto.js';
import { NotificationsService } from './notifications.service.js';

/** The signed-in user's inbox and the app tokens push goes to. */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications/me')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  inbox(@CurrentUser() user: AuthUser, @Query() page: PageQueryDto) {
    return this.notifications.inbox(user.id, page.cursor, page.limit);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.notifications.markAllRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.notifications.markRead(user.id, id);
  }

  /** The app sends its FCM token after sign-in, and whenever it changes. */
  @Post('devices')
  @HttpCode(204)
  async registerDevice(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterDeviceTokenDto,
  ) {
    await this.notifications.registerDevice(user.id, dto);
  }

  /** The app removes its token before signing out. */
  @Delete('devices/:token')
  @HttpCode(204)
  async unregisterDevice(
    @CurrentUser() user: AuthUser,
    @Param('token') token: string,
  ) {
    await this.notifications.unregisterDevice(user.id, token);
  }
}

/** Super Admin: the push and SMS delivery log. */
@ApiTags('notifications')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('notifications/deliveries')
export class DeliveriesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Query() query: ListDeliveriesQueryDto) {
    return this.notifications.deliveries(query);
  }

  @Post(':id/retry')
  retry(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.notifications.retry(id, actor);
  }
}

/** Super Admin: messages to every saver, every staff member, or both. */
@ApiTags('notifications')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Post()
  create(@Body() dto: CreateAnnouncementDto, @CurrentUser() actor: AuthUser) {
    return this.announcements.create(dto, actor);
  }

  @Get()
  list(@Query() page: PageQueryDto) {
    return this.announcements.list(page.cursor, page.limit);
  }
}
