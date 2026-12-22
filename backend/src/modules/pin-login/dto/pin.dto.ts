import { ApiProperty } from '@nestjs/swagger';
import {
  IsBase64,
  IsNotEmpty,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PIN_PATTERN } from '../pin-rules.js';

const PIN_MESSAGE = 'pin must be 6 digits';

export class SetPinDto {
  @ApiProperty({ description: 'Your password, to confirm it is you' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;

  @ApiProperty({ example: '482915' })
  @Matches(PIN_PATTERN, { message: PIN_MESSAGE })
  pin: string;
}

/** The linked device: its id and the secret it got when it was linked. */
export class DeviceCredentialsDto {
  @ApiProperty()
  @IsUUID()
  deviceId: string;

  @ApiProperty()
  @IsString()
  @Length(20, 100)
  deviceSecret: string;
}

export class PinLoginDto extends DeviceCredentialsDto {
  @ApiProperty({ example: '482915' })
  @Matches(PIN_PATTERN, { message: PIN_MESSAGE })
  pin: string;
}

export class BiometricKeyDto {
  @ApiProperty({
    description:
      "Public key of an EC P-256 key pair kept in the device's secure hardware behind the fingerprint / Face ID check: SPKI (DER), base64",
  })
  @IsBase64()
  @MaxLength(255)
  publicKey: string;

  @ApiProperty({ description: 'Your PIN, to confirm it is you' })
  @Matches(PIN_PATTERN, { message: PIN_MESSAGE })
  pin: string;
}

export class BiometricLoginDto extends DeviceCredentialsDto {
  @ApiProperty({
    description: 'The challenge from /auth/biometric-login/challenge',
  })
  @IsString()
  @Length(43, 43)
  challenge: string;

  @ApiProperty({
    description:
      'ECDSA signature (SHA-256, DER), base64, of the challenge text, made with the key behind the fingerprint check',
  })
  @IsBase64()
  @MaxLength(200)
  signature: string;
}
