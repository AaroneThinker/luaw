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
import { DevicesService } from './devices.service.js';
import {
  DeactivateDeviceDto,
  ListDevicesQueryDto,
  NewEnrollmentCodeDto,
  RegisterDeviceDto,
} from './dto/device.dto.js';

const id = new ParseUUIDPipe();

@ApiTags('devices')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  /** Register a phone or POS terminal for an Admin. Returns a one-time setup code, shown only now. */
  @Roles('SUPER_ADMIN')
  @Post()
  register(@Body() dto: RegisterDeviceDto, @CurrentUser() user: AuthUser) {
    return this.devices.register(dto, user);
  }

  /** Devices. Admins see only their own. */
  @Get()
  list(@Query() query: ListDevicesQueryDto, @CurrentUser() user: AuthUser) {
    return this.devices.list(query, user);
  }

  @Get(':id')
  get(@Param('id', id) deviceId: string, @CurrentUser() user: AuthUser) {
    return this.devices.get(deviceId, user);
  }

  /** Deactivate a lost device at once. Admins can report their own. */
  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(
    @Param('id', id) deviceId: string,
    @Body() dto: DeactivateDeviceDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devices.deactivate(deviceId, dto.reason, user);
  }

  /** New setup code: re-link the device, bring it back, or hand it to another Admin. */
  @Roles('SUPER_ADMIN')
  @Post(':id/enrollment-code')
  newEnrollmentCode(
    @Param('id', id) deviceId: string,
    @Body() dto: NewEnrollmentCodeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.devices.newEnrollmentCode(deviceId, dto, user);
  }
}
