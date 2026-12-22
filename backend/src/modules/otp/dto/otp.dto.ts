import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  trim,
} from '../../../common/validation/patterns.js';

const CODE = /^\d{6}$/;

export class OtpCodeDto {
  @ApiProperty({
    example: '123456',
    description: 'The 6-digit code from the SMS',
  })
  @Transform(trim)
  @Matches(CODE, { message: 'code is the 6 digits from the SMS' })
  code: string;
}

export class RequestPasswordResetDto {
  @ApiProperty({
    example: 'nakato.sarah',
    description: 'Username, email or phone number (+256...)',
  })
  @Transform(trim)
  @IsString()
  @Length(3, 191)
  identifier: string;
}

export class ConfirmPasswordResetDto extends RequestPasswordResetDto {
  @ApiProperty({ example: '123456' })
  @Transform(trim)
  @Matches(CODE, { message: 'code is the 6 digits from the SMS' })
  code: string;

  @ApiProperty({ minLength: PASSWORD_MIN })
  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  newPassword: string;
}
