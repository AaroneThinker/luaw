import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PageQueryDto } from '../../../common/dto/page-query.dto.js';
import { trim } from '../../../common/validation/patterns.js';
import { EntryStatus } from '../../../generated/prisma/enums.js';

export class RequestReversalDto {
  @ApiProperty({
    description: 'Receipt number of the collection or payout to reverse',
    example: 'RC-20261220-7F3K9Q',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^(RC|WD)-\d{8}-[A-Z0-9]{6}$/, {
    message:
      'receiptNumber must be a collection (RC-...) or withdrawal (WD-...) receipt number',
  })
  receiptNumber: string;

  @ApiProperty({ example: 'Entered twice by mistake' })
  @Transform(trim)
  @IsString()
  @Length(5, 255)
  reason: string;
}

export class RejectReversalDto {
  @ApiProperty({ example: 'The saver confirmed the payment was made' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

export class ListReversalsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: EntryStatus })
  @IsOptional()
  @IsEnum(EntryStatus)
  status?: EntryStatus;
}
