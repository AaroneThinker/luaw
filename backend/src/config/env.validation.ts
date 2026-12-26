import { plainToInstance, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsTimeZone,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

enum NodeEnv {
  development = 'development',
  test = 'test',
  production = 'production',
}

/** Environment variables the API needs. The app refuses to start if any is wrong. */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.development;

  @Type(() => Number)
  @IsInt()
  PORT = 3000;

  @Matches(/^mysql:\/\//, { message: 'DATABASE_URL must be a mysql:// URL' })
  DATABASE_URL: string;

  @IsString()
  @MinLength(32, {
    message: 'JWT_ACCESS_SECRET must be at least 32 characters',
  })
  JWT_ACCESS_SECRET: string;

  @IsString()
  JWT_ACCESS_TTL = '15m';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  JWT_REFRESH_TTL_DAYS = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_MAX_FAILED_ATTEMPTS = 5;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_LOCKOUT_MINUTES = 15;

  /**
   * Sessions on staff phones and POS terminals end after this many minutes
   * without a request; the app then asks for the PIN or fingerprint again.
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  DEVICE_IDLE_MINUTES = 15;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  /**
   * How many reverse proxies (Nginx, a load balancer) sit in front of the
   * API. Each adds the caller's address to X-Forwarded-For; with this set,
   * the API reads the real address from there. Rate limits (sign-in, token
   * refresh) and the audit log go by that address, so behind Nginx without
   * it everyone looks like one caller and shares the limits. 0: the API is
   * reached directly, and X-Forwarded-For is ignored (it could be faked).
   */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY_HOPS = 0;

  /** Where the business day starts and ends (daily limits, end-of-day summaries). */
  @IsTimeZone()
  BUSINESS_TIMEZONE = 'Africa/Kampala';

  /**
   * Folder for uploaded files (saver photos, national ID images). Relative
   * paths are from where the API is started. Back it up with the database.
   */
  @IsString()
  @MinLength(1)
  UPLOADS_DIR = './uploads';

  /** Printed at the top of saver statements. */
  @IsString()
  @MinLength(1)
  ORGANISATION_NAME = 'LUAW Savings';

  /**
   * Push notifications: path to the Firebase service account JSON file.
   * Left out, push is switched off (deliveries are marked SKIPPED).
   */
  @IsOptional()
  @IsString()
  FIREBASE_CREDENTIALS_FILE?: string;

  /** SMS through Africa's Talking. "sandbox" uses their test service. Left out, SMS is off. */
  @IsOptional()
  @IsString()
  AT_USERNAME?: string;

  @IsOptional()
  @IsString()
  AT_API_KEY?: string;

  /** Registered sender name or short code; left out, Africa's Talking picks one. */
  @IsOptional()
  @IsString()
  AT_SENDER_ID?: string;
}

export function validateEnv(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(
      `Invalid environment:\n${errors.map((e) => `- ${Object.values(e.constraints ?? {}).join(', ')}`).join('\n')}`,
    );
  }
  return validated;
}
