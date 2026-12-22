import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Ip,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowWithoutPin } from '../../common/decorators/allow-without-pin.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  BiometricKeyDto,
  BiometricLoginDto,
  DeviceCredentialsDto,
  PinLoginDto,
  SetPinDto,
} from './dto/pin.dto.js';
import { PinLoginService } from './pin-login.service.js';

@ApiTags('auth')
@Controller('auth')
export class PinLoginController {
  constructor(private readonly pins: PinLoginService) {}

  /** Choose or change your PIN (staff). Needs your password. */
  @ApiBearerAuth()
  @AllowWithoutPin()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Put('pin')
  setPin(
    @Body() dto: SetPinDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.pins.setPin(dto, user, ip);
  }

  /** Log in on a linked device with its id and secret and your PIN. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('pin-login')
  @HttpCode(200)
  pinLogin(@Body() dto: PinLoginDto, @Ip() ip: string) {
    return this.pins.pinLogin(dto, ip);
  }

  /** Turn on fingerprint / Face ID login for this device. Needs your PIN. */
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Put('biometric-key')
  addBiometricKey(
    @Body() dto: BiometricKeyDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.pins.addBiometricKey(dto, user, ip);
  }

  /** Turn off fingerprint / Face ID login for this device. */
  @ApiBearerAuth()
  @Delete('biometric-key')
  @HttpCode(204)
  async removeBiometricKey(@CurrentUser() user: AuthUser, @Ip() ip: string) {
    await this.pins.removeBiometricKey(user, ip);
  }

  /** Step 1 of fingerprint login: a one-time challenge to sign. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('biometric-login/challenge')
  @HttpCode(200)
  biometricChallenge(@Body() dto: DeviceCredentialsDto) {
    return this.pins.biometricChallenge(dto);
  }

  /** Step 2: send the signed challenge to get a session. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('biometric-login')
  @HttpCode(200)
  biometricLogin(@Body() dto: BiometricLoginDto, @Ip() ip: string) {
    return this.pins.biometricLogin(dto, ip);
  }
}
