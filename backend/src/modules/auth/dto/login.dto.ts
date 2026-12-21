import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({
    description: 'Username or email address',
    example: 'superadmin',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(191)
  identifier: string;

  @ApiProperty({ example: 'ChangeMe!2026' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({
    description:
      'Staff only: a linked phone or POS terminal. Send with deviceSecret.',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({
    description: 'The secret the device got when it was linked',
  })
  @ValidateIf((o: LoginDto) => o.deviceId !== undefined)
  @IsString()
  @Length(20, 100)
  deviceSecret?: string;

  @ApiPropertyOptional({
    description:
      'Staff only, first login on a new device: the setup code from the Super Admin. Links the device and returns its secret once.',
    example: 'K7MQ-2XPA',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.replace(/[\s-]/g, '').toUpperCase()
      : value,
  )
  @Matches(/^[A-HJ-NP-Z2-9]{8}$/, {
    message: 'enrollmentCode must be the 8-character setup code',
  })
  enrollmentCode?: string;
}
