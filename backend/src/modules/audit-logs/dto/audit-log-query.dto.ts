import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AuditLogQueryDto {
  @ApiPropertyOptional({ description: 'Who did it' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({
    example: 'withdrawal.',
    description:
      'An action such as withdrawal.pay, or the start of one ending in a dot (withdrawal.) for all of them',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[a-z_]+(\.[a-z_]+)*\.?$/, {
    message: 'action looks like withdrawal.pay or withdrawal.',
  })
  @Length(1, 100)
  action?: string;

  @ApiPropertyOptional({ example: 'withdrawal_request' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[a-z_]+$/, { message: 'entityType looks like withdrawal_request' })
  @Length(1, 50)
  entityType?: string;

  @ApiPropertyOptional({ description: 'Everything done to one record' })
  @IsOptional()
  @Transform(trim)
  @Length(1, 36)
  entityId?: string;

  @ApiPropertyOptional({ description: 'On or after (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Before (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @Matches(/^\d{1,19}$/, { message: 'cursor is a nextCursor value' })
  cursor?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}
