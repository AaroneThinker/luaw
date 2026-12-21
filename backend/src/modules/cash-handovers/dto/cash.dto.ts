import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import { AMOUNT_PATTERN, amountMessage } from '../../../common/money/amount.js';
import {
  HandoverStatus,
  PaymentMethod,
} from '../../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const CURRENCY = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- handovers ----------

/** Cash an Admin hands over at the office or banks. Lowers their cash in hand. */
export class RecordHandoverDto {
  @ApiProperty({
    description:
      'UUID made on the device. Sending it again returns the handover already saved.',
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({ example: 'UGX' })
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currencyCode must be a 3-letter code' })
  currencyCode: string;

  @ApiProperty({ example: '1500000' })
  @Matches(AMOUNT_PATTERN, { message: amountMessage('amount') })
  amount: string;

  @ApiProperty({
    enum: PaymentMethod,
    description: 'CASH handed over at the office, or BANK deposit',
  })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'Required for BANK: one of the bank accounts for this currency',
  })
  @IsOptional()
  @IsUUID()
  bankAccountId?: string;

  @ApiPropertyOptional({
    example: 'DS-0045821',
    description: 'Deposit slip number; required for BANK',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  reference?: string;

  @ApiProperty({ description: 'When the cash was handed over (ISO 8601)' })
  @IsISO8601({ strict: true })
  handedOverAt: string;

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

export class ListHandoversQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Super Admin only; Admins see their own',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiPropertyOptional({ enum: HandoverStatus })
  @IsOptional()
  @IsEnum(HandoverStatus)
  status?: HandoverStatus;

  @ApiPropertyOptional({ example: 'UGX' })
  @IsOptional()
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currency must be a 3-letter code' })
  currency?: string;

  @ApiPropertyOptional({ description: 'Handed over on or after (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Handed over before (ISO 8601)' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}

export class ConfirmHandoverDto {
  @ApiPropertyOptional({ example: 'Matches the bank statement' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  note?: string;
}

export class FlagDto {
  @ApiProperty({ example: 'Deposit slip amount does not match' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  note: string;
}

export class AgentQueryDto {
  @ApiPropertyOptional({
    description:
      'Super Admin only: one Admin. Left out, the Super Admin gets every Admin; Admins always get their own.',
  })
  @IsOptional()
  @IsUUID()
  agentId?: string;
}

// ---------- end of day ----------

export class DeclaredCashDto {
  @ApiProperty({ example: 'UGX' })
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currencyCode must be a 3-letter code' })
  currencyCode: string;

  @ApiProperty({
    example: '250000',
    description: 'Cash counted in hand; "0" if none',
  })
  @Matches(AMOUNT_PATTERN, { message: amountMessage('amount') })
  amount: string;
}

/** The Admin counts the cash they hold at the end of the day and declares it. */
export class SubmitDayEndDto {
  @ApiPropertyOptional({
    example: '2026-12-21',
    description: 'The business day; today when left out',
  })
  @IsOptional()
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date?: string;

  @ApiProperty({ type: [DeclaredCashDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => DeclaredCashDto)
  declared: DeclaredCashDto[];

  @ApiPropertyOptional({ example: 'UGX 2,000 short: change given to a saver' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  note?: string;
}

export class DayEndQueryDto extends AgentQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-21',
    description: 'The business day; today when left out',
  })
  @IsOptional()
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date?: string;
}

export class ReconcileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  note?: string;
}

// ---------- bank accounts ----------

export class CreateBankAccountDto {
  @ApiProperty({ example: 'UGX' })
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currencyCode must be a 3-letter code' })
  currencyCode: string;

  @ApiProperty({ example: 'Stanbic Bank' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  bankName: string;

  @ApiPropertyOptional({ example: 'Kampala Road' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  branch?: string;

  @ApiProperty({ example: 'LUAW Savings Group' })
  @Transform(trim)
  @IsString()
  @Length(2, 150)
  accountName: string;

  @ApiProperty({ example: '9030012345678' })
  @Transform(trim)
  @IsString()
  @Length(4, 50)
  accountNumber: string;
}

export class UpdateBankAccountDto extends PartialType(
  OmitType(CreateBankAccountDto, ['currencyCode'] as const),
) {
  @ApiPropertyOptional({ description: 'false hides it from Admins' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class BankAccountQueryDto {
  @ApiPropertyOptional({ example: 'UGX' })
  @IsOptional()
  @Transform(upper)
  @Matches(CURRENCY, { message: 'currency must be a 3-letter code' })
  currency?: string;
}
