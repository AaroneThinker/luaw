import { ApiProperty, PartialType, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateCurrencyDto {
  @ApiProperty({ example: 'UGX', description: 'ISO 4217 code' })
  @Matches(/^[A-Z]{3}$/, {
    message: 'code must be 3 capital letters, e.g. UGX',
  })
  code: string;

  @ApiProperty({ example: 'Ugandan Shilling' })
  @IsString()
  @Length(2, 50)
  name: string;

  @ApiProperty({ example: 'USh' })
  @IsString()
  @Length(1, 10)
  symbol: string;

  @ApiProperty({
    example: 0,
    description: 'Decimals shown for amounts (UGX 0, USD 2)',
  })
  @IsInt()
  @Min(0)
  @Max(2)
  decimalPlaces: number;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCurrencyDto extends PartialType(
  OmitType(CreateCurrencyDto, ['code'] as const),
) {}
