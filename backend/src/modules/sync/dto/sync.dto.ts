import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import { SyncStatus } from '../../../generated/prisma/enums.js';
import { RecordCollectionDto } from '../../collections/dto/collection.dto.js';

export const SYNC_TYPES = ['saver_registration', 'collection'] as const;
export type SyncType = (typeof SYNC_TYPES)[number];

/** Most items one batch may carry; the app sends the rest in the next one. */
export const MAX_SYNC_ITEMS = 100;

/** One record from the device's offline queue. */
export class SyncItemDto {
  @ApiProperty({ enum: SYNC_TYPES })
  @IsIn(SYNC_TYPES)
  type: SyncType;

  @ApiProperty({
    description:
      'UUID the device gave the record when it was made. Also its idempotency key.',
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({
    description:
      'The record: the body of POST /savers for saver_registration, or a collection (see SyncCollectionDto)',
    type: Object,
  })
  @IsObject()
  data: Record<string, unknown>;
}

export class SyncPushDto {
  @ApiProperty({
    type: [SyncItemDto],
    description: `Oldest first, at most ${MAX_SYNC_ITEMS}. A collection for a saver registered offline must come after the registration.`,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SYNC_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => SyncItemDto)
  items: SyncItemDto[];
}

/**
 * A collection from the offline queue. Like POST /collections, but the
 * account can also be named by the offline registration it belongs to
 * (`saverKey` + `currency`), because the device never got its id.
 */
export class SyncCollectionDto extends OmitType(RecordCollectionDto, [
  'accountId',
] as const) {
  @ApiPropertyOptional({ description: 'The account, when the device knows it' })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({
    description:
      'Idempotency key of the offline saver registration this collection is for',
  })
  @IsOptional()
  @IsUUID()
  saverKey?: string;

  @ApiPropertyOptional({ example: 'UGX', description: 'With saverKey' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code' })
  currency?: string;
}

/** Savers the device keeps for offline search and card lookup. */
export class SyncSaversQueryDto {
  @ApiPropertyOptional({
    description:
      'Only savers changed since this time: pass the serverTime from the last full download',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  since?: string;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ default: 200, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit = 200;
}

export class SyncLogsQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({
    description: 'Super Admin only; Admins see their own',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiPropertyOptional({ enum: SyncStatus })
  @IsOptional()
  @IsEnum(SyncStatus)
  status?: SyncStatus;
}
