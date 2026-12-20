import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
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

  @ApiProperty({
    required: false,
    description: 'Registered device id (phones and POS terminals)',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}
