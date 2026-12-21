import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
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

/** The Super Admin adds an Admin. They get a temporary password to change at first login. */
export class CreateAdminDto {
  @ApiProperty({ example: 'Grace Achieng' })
  @Transform(trim)
  @IsString()
  @Length(2, 150)
  fullName: string;

  @ApiProperty({ example: 'grace.a' })
  @Transform(lower)
  @Matches(USERNAME, { message: USERNAME_MESSAGE })
  username: string;

  @ApiProperty({ example: '+256700123456' })
  @Transform(trim)
  @Matches(PHONE, { message: `phone ${PHONE_MESSAGE}` })
  phone: string;

  @ApiPropertyOptional({ example: 'grace@example.com' })
  @IsOptional()
  @Transform(lower)
  @IsEmail()
  @MaxLength(191)
  email?: string;
}

export class UpdateAdminDto extends PartialType(CreateAdminDto) {}

export class ListStaffQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['SUPER_ADMIN', 'ADMIN'] })
  @IsOptional()
  @IsEnum(['SUPER_ADMIN', 'ADMIN'] as const, {
    message: 'role must be SUPER_ADMIN or ADMIN',
  })
  role?: 'SUPER_ADMIN' | 'ADMIN';

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ description: 'Name, username, phone or email' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;
}

export class StatusReasonDto {
  @ApiProperty({ example: 'Under investigation for a cash shortage' })
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(PASSWORD_MAX)
  currentPassword: string;

  @ApiProperty({ minLength: PASSWORD_MIN })
  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  newPassword: string;
}
