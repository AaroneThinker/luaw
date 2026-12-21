import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import {
  AnnouncementAudience,
  DeliveryChannel,
  DeliveryStatus,
  Platform,
} from '../../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDeviceTokenDto {
  @ApiProperty({ description: 'The FCM registration token from the app' })
  @Transform(trim)
  @IsString()
  @Length(20, 255)
  token: string;

  @ApiProperty({ enum: Platform })
  @IsEnum(Platform)
  platform: Platform;
}

export class ListDeliveriesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: DeliveryStatus })
  @IsOptional()
  @IsEnum(DeliveryStatus)
  status?: DeliveryStatus;

  @ApiPropertyOptional({ enum: DeliveryChannel })
  @IsOptional()
  @IsEnum(DeliveryChannel)
  channel?: DeliveryChannel;

  @ApiPropertyOptional({ description: 'Deliveries to one user' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class CreateAnnouncementDto {
  @ApiProperty({ example: 'Office closed on Friday' })
  @Transform(trim)
  @IsString()
  @Length(3, 150)
  title: string;

  @ApiProperty({
    example:
      'The office is closed on Friday 25 December. Collections go on as usual.',
  })
  @Transform(trim)
  @IsString()
  @Length(3, 500)
  body: string;

  @ApiProperty({
    enum: AnnouncementAudience,
    description: 'SAVERS, STAFF (Admins and Super Admins) or EVERYONE',
  })
  @IsEnum(AnnouncementAudience)
  audience: AnnouncementAudience;
}
