import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { OtpPurpose, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** A code works for 10 minutes. */
export const OTP_TTL_MS = 10 * 60_000;
/** Tries per code, right or wrong; then a new code is needed. */
export const OTP_MAX_TRIES = 5;
/** Wait between codes for the same person and purpose. */
export const OTP_RESEND_AFTER_MS = 60_000;
/** Codes per person and purpose in any hour. */
export const OTP_MAX_PER_HOUR = 5;

const TEXT: Record<OtpPurpose, string> = {
  PHONE_VERIFICATION: 'Your code to confirm your phone number is',
  PASSWORD_RESET: 'Your code to set a new password is',
  WITHDRAWAL_PAYOUT: 'Your code to collect your withdrawal is',
};

export interface IssueOptions {
  /** What the code is for, such as a withdrawal request; it works for nothing else. */
  subjectId?: string;
  /** The whole SMS, in place of the standard one. */
  message?: (code: string) => string;
}

/** +256700123456 -> +256******456, to show where a code went. */
export function maskPhone(phone: string) {
  return `${phone.slice(0, 4)}${'*'.repeat(Math.max(phone.length - 7, 0))}${phone.slice(-3)}`;
}

/**
 * One-time codes sent by SMS, for confirming a phone number, setting a new
 * password and collecting a withdrawal. Six digits, valid for 10 minutes, at most five
 * tries each. A new code replaces any earlier unused one. Only a keyed hash
 * of the code is stored, and its SMS is hidden from the delivery log.
 *
 * Using a code is two steps: check() outside the caller's transaction, so a
 * wrong guess always counts; then consume() inside the change the code
 * allows, so the code is used up only if that change is saved.
 */
@Injectable()
export class OtpService {
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
  }

  /**
   * Sends a new code to the user's phone. Refused (429) within a minute of
   * the last code, or after five in an hour.
   */
  async issue(
    user: { id: string; phone: string },
    purpose: OtpPurpose,
    tx: Prisma.TransactionClient = this.prisma,
    options: IssueOptions = {},
  ) {
    const now = new Date();
    const recent = await tx.otpCode.findMany({
      where: {
        userId: user.id,
        purpose,
        createdAt: { gte: new Date(now.getTime() - 60 * 60_000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (
      recent[0] &&
      now.getTime() - recent[0].createdAt.getTime() < OTP_RESEND_AFTER_MS
    ) {
      throw new HttpException(
        'A code was just sent. Wait a minute before asking for another.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (recent.length >= OTP_MAX_PER_HOUR) {
      throw new HttpException(
        'Too many codes asked for. Try again in an hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Earlier codes stop working.
    await tx.otpCode.updateMany({
      where: {
        userId: user.id,
        purpose,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { expiresAt: now },
    });
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    await tx.otpCode.create({
      data: {
        id,
        userId: user.id,
        purpose,
        channel: 'SMS',
        destination: user.phone,
        subjectId: options.subjectId,
        codeHash: this.hash(id, code),
        expiresAt,
      },
    });
    await this.notifications.sendSms(
      {
        userId: user.id,
        phone: user.phone,
        body:
          options.message?.(code) ??
          `${TEXT[purpose]} ${code}. It works for 10 minutes. Never share it with anyone.`,
        sensitive: true,
      },
      tx,
    );
    return { sentTo: maskPhone(user.phone), expiresAt };
  }

  /**
   * Checks a code against the latest one sent to the user's current phone
   * (for `subjectId`, when given) and returns its id for consume(). Each call uses up one try, taken before comparing, so
   * guesses sent side by side can't get more than five tries.
   */
  async check(
    user: { id: string; phone: string },
    purpose: OtpPurpose,
    code: string,
    subjectId?: string,
  ) {
    const now = new Date();
    const otp = await this.prisma.otpCode.findFirst({
      where: {
        userId: user.id,
        purpose,
        // A code sent to an old number doesn't confirm the new one.
        destination: user.phone,
        ...(subjectId ? { subjectId } : {}),
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true, attempts: true },
    });
    const { count } = otp
      ? await this.prisma.otpCode.updateMany({
          where: {
            id: otp.id,
            consumedAt: null,
            attempts: { lt: OTP_MAX_TRIES },
          },
          data: { attempts: { increment: 1 } },
        })
      : { count: 0 };
    if (!otp || count === 0) {
      throw new BadRequestException(
        'This code has expired or was used up. Ask for a new one.',
      );
    }

    if (!this.matches(otp.codeHash, this.hash(otp.id, code))) {
      const left = OTP_MAX_TRIES - otp.attempts - 1;
      throw new BadRequestException(
        left > 0
          ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : 'Wrong code. Ask for a new one.',
      );
    }
    return otp.id;
  }

  /** Uses up a checked code, inside the change it allows. */
  async consume(id: string, tx: Prisma.TransactionClient) {
    const { count } = await tx.otpCode.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count === 0) {
      throw new BadRequestException(
        'This code was already used. Ask for a new one.',
      );
    }
  }

  /** HMAC with a server secret: a leaked table doesn't give the codes away. */
  private hash(id: string, code: string) {
    return createHmac('sha256', this.secret)
      .update(`otp:${id}:${code}`)
      .digest('hex');
  }

  private matches(a: string, b: string) {
    return (
      a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
    );
  }
}
