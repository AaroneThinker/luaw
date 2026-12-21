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
import { AMOUNT_PATTERN, amountMessage } from '../../../common/money/amount.js';
import {
  PaymentMethod,
  WithdrawalStatus,
} from '../../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** A saver asks to withdraw from one of their accounts. */
export class RequestWithdrawalDto {
  @ApiProperty({ description: 'One of your own accounts' })
  @IsUUID()
  accountId: string;

  @ApiProperty({ example: '100000' })
  @Matches(AMOUNT_PATTERN, { message: amountMessage('amount') })
  amount: string;

  @ApiPropertyOptional({ example: 'School fees' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  note?: string;
}

export class MyWithdrawalsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: WithdrawalStatus })
  @IsOptional()
  @IsEnum(WithdrawalStatus)
  status?: WithdrawalStatus;
}

export class ListWithdrawalsQueryDto extends MyWithdrawalsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  saverId?: string;

  @ApiPropertyOptional({ description: 'Who paid it out' })
  @IsOptional()
  @IsUUID()
  paidOutById?: string;

  @ApiPropertyOptional({ example: 'UGX' })
  @IsOptional()
  @Transform(upper)
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code' })
  currency?: string;

  @ApiPropertyOptional({ description: 'Requested on or after (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Requested before (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}

export class RejectWithdrawalDto {
  @ApiProperty({ example: 'Please come to the office with your ID' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

/** Recording that the money was handed to the saver. */
export class PayOutDto {
  @ApiProperty({
    enum: PaymentMethod,
    description:
      "CASH handed to the saver (an Admin's comes out of their cash in hand), or BANK transfer",
  })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({
    example: 'TRF-88213',
    description: 'Required for BANK: the transfer reference',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;
}
