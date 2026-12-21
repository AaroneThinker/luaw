import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import { EntryStatus } from '../../../generated/prisma/enums.js';

/** A plain positive amount as a string: digits, optional 1-2 decimals, no commas. */
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const AMOUNT_MESSAGE =
  'must be a plain amount like "50000" or "12.50" (no commas; the app strips them)';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Cash an Admin has just picked up from a saver. */
export class RecordCollectionDto {
  @ApiProperty({
    description:
      'UUID made on the device for this collection. Sending it again returns the receipt already issued.',
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({ description: "The saver's account in the currency collected" })
  @IsUUID()
  accountId: string;

  @ApiProperty({ example: '50000', description: 'Amount as a string' })
  @Matches(AMOUNT, { message: `amount ${AMOUNT_MESSAGE}` })
  amount: string;

  @ApiProperty({
    description: 'Time on the device when the cash was taken (ISO 8601)',
    example: '2026-12-21T09:15:00+03:00',
  })
  @IsISO8601({ strict: true })
  collectedAt: string;

  @ApiPropertyOptional({
    description:
      "Registered phone or POS terminal. When sent, it must be the Admin's own active device.",
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({ example: 0.3476 })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 32.5825 })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;
}

export class ListCollectionsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Collected on or after (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Collected before (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({
    description: 'Super Admin only; Admins always see their own',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  saverId?: string;

  @ApiPropertyOptional({ example: 'UGX' })
  @IsOptional()
  @Transform(upper)
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code' })
  currency?: string;

  @ApiPropertyOptional({ enum: EntryStatus })
  @IsOptional()
  @IsEnum(EntryStatus)
  status?: EntryStatus;
}

export class RejectCollectionDto {
  @ApiProperty({ example: 'Amount does not match the cash handed over' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

/** Limits for one currency: for one Admin, or the default for every Admin. */
export class SetCollectionLimitDto {
  @ApiProperty({ example: 'UGX' })
  @Transform(upper)
  @Matches(/^[A-Z]{3}$/, { message: 'currencyCode must be a 3-letter code' })
  currencyCode: string;

  @ApiPropertyOptional({
    description: 'Leave out to set the default for every Admin',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiProperty({
    example: '2000000',
    description: 'Largest single collection without approval',
  })
  @Matches(AMOUNT, { message: `perTxnMax ${AMOUNT_MESSAGE}` })
  perTxnMax: string;

  @ApiProperty({
    example: '10000000',
    description: 'Largest total per business day without approval',
  })
  @Matches(AMOUNT, { message: `perDayMax ${AMOUNT_MESSAGE}` })
  perDayMax: string;
}
