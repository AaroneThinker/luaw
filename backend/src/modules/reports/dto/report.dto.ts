import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ReconciliationStatus } from '../../../generated/prisma/enums.js';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const CURRENCY = /^[A-Z]{3}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * A range of business days, both ends included, in the organisation's time
 * zone. Left out, `to` is today and `from` is 29 days before it.
 */
export class DateRangeQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE, { message: 'from must be a date written YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-21', description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE, { message: 'to must be a date written YYYY-MM-DD' })
  to?: string;

  @ApiPropertyOptional({ example: 'UGX' })
  @IsOptional()
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currencyCode must be a 3-letter code' })
  currencyCode?: string;
}

/** A date range for one Admin, or (Super Admin only) every Admin. */
export class AgentRangeQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({
    description:
      'Super Admin only: one Admin. Left out, the Super Admin gets every Admin; Admins always get their own.',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;
}

export class ReconciliationQueryDto extends AgentRangeQueryDto {
  @ApiPropertyOptional({
    enum: ReconciliationStatus,
    description: 'Only days with this review status',
  })
  @IsOptional()
  @IsEnum(ReconciliationStatus)
  status?: ReconciliationStatus;
}

export class CollectionMapQueryDto extends AgentRangeQueryDto {
  @ApiPropertyOptional({
    default: 1000,
    minimum: 1,
    maximum: 5000,
    description: 'Most points to return, newest first',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  limit = 1000;
}

export class SavingsTotalsQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-30',
    description:
      'Balances at the end of this business day (YYYY-MM-DD). Left out: now.',
  })
  @IsOptional()
  @Matches(DATE, { message: 'date must be a date written YYYY-MM-DD' })
  date?: string;
}

export class StatementQueryDto {
  @ApiPropertyOptional({
    example: '2026-11',
    description: 'The month, YYYY-MM. Left out: the current month.',
  })
  @IsOptional()
  @Matches(MONTH, { message: 'month must be written YYYY-MM' })
  month?: string;
}
