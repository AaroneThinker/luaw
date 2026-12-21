import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import { DeviceStatus, DeviceType } from '../../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** The Super Admin registers a phone or POS terminal for an Admin. */
export class RegisterDeviceDto {
  @ApiProperty({ description: 'The Admin (or Super Admin) who will use it' })
  @IsUUID()
  agentId: string;

  @ApiProperty({ enum: DeviceType })
  @IsEnum(DeviceType)
  type: DeviceType;

  @ApiProperty({ example: 'V2S1234567890' })
  @Transform(trim)
  @IsString()
  @Length(3, 100)
  serialNumber: string;

  @ApiPropertyOptional({ example: 'Sunmi' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 50)
  vendor?: string;

  @ApiPropertyOptional({ example: 'V2s' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 50)
  model?: string;

  @ApiPropertyOptional({ example: 'Kawempe terminal 3' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  label?: string;
}

export class ListDevicesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Super Admin only; Admins see their own',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiPropertyOptional({ enum: DeviceStatus })
  @IsOptional()
  @IsEnum(DeviceStatus)
  status?: DeviceStatus;

  @ApiPropertyOptional({ enum: DeviceType })
  @IsOptional()
  @IsEnum(DeviceType)
  type?: DeviceType;
}

export class DeactivateDeviceDto {
  @ApiProperty({ example: 'Lost in the field on 21 Dec' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

/** A new setup code: to re-link a device, bring a deactivated one back, or hand it to another Admin. */
export class NewEnrollmentCodeDto {
  @ApiPropertyOptional({
    description: 'Hand the device to this Admin instead',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;
}
