import {
  Body,
  Controller,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  ConfirmPasswordResetDto,
  OtpCodeDto,
  RequestPasswordResetDto,
} from './dto/otp.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/** Per IP, on top of the per-person limits on codes. */
const SEND_LIMIT = { default: { limit: 5, ttl: 60_000 } };
const CONFIRM_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/** Forgot password, and a first password for savers registered by an Admin. */
@ApiTags('auth')
@Public()
@Controller('auth/password-reset')
export class PasswordResetController {
  constructor(private readonly reset: PasswordResetService) {}

  /** Sends a code by SMS if the account exists; the answer is the same either way. */
  @Throttle(SEND_LIMIT)
  @Post('request')
  @HttpCode(200)
  request(@Body() dto: RequestPasswordResetDto, @Ip() ip: string) {
    return this.reset.request(dto, ip);
  }

  /** The code and the new password. Every session ends; log in again. */
  @Throttle(CONFIRM_LIMIT)
  @Post('confirm')
  @HttpCode(200)
  confirm(@Body() dto: ConfirmPasswordResetDto, @Ip() ip: string) {
    return this.reset.confirm(dto, ip);
  }
}

/** The signed-in user confirms their own phone number. */
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/phone-verification')
export class MyPhoneVerificationController {
  constructor(private readonly phones: PhoneVerificationService) {}

  @Throttle(SEND_LIMIT)
  @Post()
  @HttpCode(200)
  send(@CurrentUser() user: AuthUser) {
    return this.phones.send({ kind: 'self', userId: user.id });
  }

  @Throttle(CONFIRM_LIMIT)
  @Post('confirm')
  @HttpCode(200)
  confirm(@CurrentUser() user: AuthUser, @Body() dto: OtpCodeDto) {
    return this.phones.confirm({ kind: 'self', userId: user.id }, dto.code, {
      actorId: user.id,
      deviceId: user.deviceId,
    });
  }
}

/**
 * Staff confirm a saver's phone, e.g. while registering them in the field:
 * the saver reads out the code they got.
 */
@ApiTags('savers')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('savers/:id/phone-verification')
export class SaverPhoneVerificationController {
  constructor(private readonly phones: PhoneVerificationService) {}

  @Throttle(SEND_LIMIT)
  @Post()
  @HttpCode(200)
  send(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.phones.send({ kind: 'saver', userId: id });
  }

  @Throttle(CONFIRM_LIMIT)
  @Post('confirm')
  @HttpCode(200)
  confirm(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OtpCodeDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.phones.confirm({ kind: 'saver', userId: id }, dto.code, {
      actorId: actor.id,
      deviceId: actor.deviceId,
    });
  }
}

/**
 * A saver who signed up from the app confirms their phone while waiting
 * for approval. The first code is sent with the sign-up; the id is the one
 * the sign-up returned.
 */
@ApiTags('savers')
@Public()
@Controller('savers/register/:id/phone-verification')
export class SignUpPhoneVerificationController {
  constructor(private readonly phones: PhoneVerificationService) {}

  /** Another code, if the first didn't arrive. */
  @Throttle(SEND_LIMIT)
  @Post()
  @HttpCode(200)
  send(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.phones.send({ kind: 'sign-up', userId: id });
  }

  @Throttle(CONFIRM_LIMIT)
  @Post('confirm')
  @HttpCode(200)
  confirm(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OtpCodeDto,
    @Ip() ip: string,
  ) {
    return this.phones.confirm({ kind: 'sign-up', userId: id }, dto.code, {
      ipAddress: ip,
    });
  }
}
