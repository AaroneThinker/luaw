import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import {
  lower,
  PASSWORD_MAX,
  PASSWORD_MIN,
  PHONE,
  PHONE_MESSAGE,
  trim,
  USERNAME,
  USERNAME_MESSAGE,
} from '../../../common/validation/patterns.js';
import { UserStatus } from '../../../generated/prisma/enums.js';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const upperAll = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v))
    : value;


/** What every registration captures, whoever does it. */
export class SaverDetailsDto {
  @ApiProperty({ example: 'Nakato Sarah' })
  @Transform(trim)
  @IsString()
  @Length(2, 150)
  fullName: string;

  @ApiProperty({ example: '+256700123456' })
  @Transform(trim)
  @Matches(PHONE, { message: `phone ${PHONE_MESSAGE}` })
  phone: string;

  @ApiPropertyOptional({ example: 'sarah@example.com' })
  @IsOptional()
  @Transform(lower)
  @IsEmail()
  @MaxLength(191)
  email?: string;

  @ApiPropertyOptional({
    description: 'National ID / NIN',
    example: 'CM9001234567AB',
  })
  @IsOptional()
  @Transform(upper)
  @IsString()
  @Length(5, 30)
  nationalId?: string;

  @ApiPropertyOptional({ example: 'Mukasa John' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 150)
  nextOfKinName?: string;

  @ApiPropertyOptional({ example: '+256700765432' })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE, { message: `nextOfKinPhone ${PHONE_MESSAGE}` })
  nextOfKinPhone?: string;

  @ApiPropertyOptional({ example: 'Brother' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 50)
  nextOfKinRelationship?: string;

  @ApiProperty({
    example: ['UGX'],
    description: 'Currencies to open a savings account in; at least one',
  })
  @Transform(upperAll)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ArrayUnique()
  @Matches(/^[A-Z]{3}$/, {
    each: true,
    message: 'each currency must be a 3-letter code, e.g. UGX',
  })
  currencies: string[];

  @ApiPropertyOptional({
    example: 'UGX',
    description: 'Must be one of `currencies`; defaults to the first',
  })
  @IsOptional()
  @Transform(upper)
  @Matches(/^[A-Z]{3}$/, {
    message: 'preferredCurrency must be a 3-letter code, e.g. UGX',
  })
  preferredCurrency?: string;
}

/**
 * An Admin or Super Admin registers a saver, from the web portal or in the
 * field. The saver is active straight away. Field registrations send the
 * idempotency key, GPS and the time on the device; the device is the one
 * the Admin logged in on.
 */
export class CreateSaverDto extends SaverDetailsDto {
  @ApiPropertyOptional({
    example: 'nakato.sarah',
    description: 'Made from the customer number when left out',
  })
  @IsOptional()
  @Transform(lower)
  @Matches(USERNAME, { message: USERNAME_MESSAGE })
  username?: string;

  @ApiPropertyOptional({ example: 'Kawempe' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  area?: string;

  @ApiPropertyOptional({
    description: 'UID of the NFC savings card issued now',
  })
  @IsOptional()
  @Transform(upper)
  @Matches(/^[0-9A-F:]{4,64}$/, {
    message: 'nfcCardUid must be a hex card UID',
  })
  nfcCardUid?: string;

  @ApiPropertyOptional({
    description:
      'UUID made on the device. Sending the same registration again returns the saver already saved.',
  })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;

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

  @ApiPropertyOptional({
    description: 'Time on the device when the saver was registered (ISO 8601)',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  registeredAt?: string;
}

/** A saver signs up from the mobile app. Stays PENDING until approved. */
export class SelfRegisterDto extends SaverDetailsDto {
  @ApiProperty({ example: 'nakato.sarah' })
  @Transform(lower)
  @Matches(USERNAME, { message: USERNAME_MESSAGE })
  username: string;

  @ApiProperty({ example: 'a-long-passphrase', minLength: PASSWORD_MIN })
  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  password: string;
}

export class ListSaversQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Name, phone, username or email (contains), or an exact customer or account number',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  q?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class LookupSaverQueryDto {
  @ApiProperty({
    description:
      'Value read from a savings card: QR code, NFC card UID, customer number or account number',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  code: string;
}

export class RejectSaverDto {
  @ApiProperty({ example: 'Could not confirm the phone number' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

export class OpenAccountDto {
  @ApiProperty({ example: 'USD' })
  @Transform(upper)
  @Matches(/^[A-Z]{3}$/, { message: 'currencyCode must be a 3-letter code' })
  currencyCode: string;
}

export class LinkCardDto {
  @ApiProperty({
    description: 'UID of the NFC savings card',
    example: '04:A2:3B:1C',
  })
  @Transform(upper)
  @Matches(/^[0-9A-F:]{4,64}$/, {
    message: 'nfcCardUid must be a hex card UID',
  })
  nfcCardUid: string;
}
