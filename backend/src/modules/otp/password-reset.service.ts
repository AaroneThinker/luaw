import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PHONE } from '../../common/validation/patterns.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { AuthService, BCRYPT_ROUNDS } from '../auth/auth.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type {
  ConfirmPasswordResetDto,
  RequestPasswordResetDto,
} from './dto/otp.dto.js';
import { OtpService } from './otp.service.js';

/** The same answer whether or not an account matched, so nobody can probe who is registered. */
export const RESET_REQUESTED =
  'If the details match an account, a code was sent by SMS to its phone number. It works for 10 minutes.';
/** Also the answer when no account matches. */
const NO_CODE = 'This code has expired or was used up. Ask for a new one.';

/**
 * Forgot password: a code by SMS to the phone on record, then the code and
 * a new password. Also how savers registered by an Admin set their first
 * password. For savers and Admins only: a Super Admin password is reset
 * with `npm run user:reset-password` on the server, so taking over a phone
 * number can't take over the whole system.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger('PasswordReset');

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly audit: AuditLogsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Sends a code if an account matches; says the same either way. */
  async request(dto: RequestPasswordResetDto, ipAddress?: string) {
    const user = await this.find(dto.identifier);
    if (user) {
      try {
        await this.otp.issue(user, 'PASSWORD_RESET');
        await this.audit.record({
          actorId: user.id,
          action: 'auth.password_reset_requested',
          entityType: 'user',
          entityId: user.id,
          ipAddress,
        });
      } catch (err) {
        // Too many codes: answer as usual rather than show the account exists.
        if (
          !(err instanceof HttpException) ||
          err.getStatus() !== Number(HttpStatus.TOO_MANY_REQUESTS)
        ) {
          throw err;
        }
        this.logger.warn(`Reset codes held back for user ${user.id}`);
      }
    }
    return { message: RESET_REQUESTED };
  }

  /**
   * Sets the new password. Also unlocks the account, ends every session,
   * and confirms the phone (the code reached it).
   */
  async confirm(dto: ConfirmPasswordResetDto, ipAddress?: string) {
    const user = await this.find(dto.identifier);
    if (!user) throw new BadRequestException(NO_CODE);
    const codeId = await this.otp.check(user, 'PASSWORD_RESET', dto.code);
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);

    await this.prisma.$transaction(async (tx) => {
      await this.otp.consume(codeId, tx);
      const now = new Date();
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          phoneVerifiedAt: user.phoneVerifiedAt ?? now,
        },
      });
      await this.auth.endAllSessions(user.id, tx);
      await this.audit.record(
        {
          actorId: user.id,
          action: 'auth.password_reset',
          entityType: 'user',
          entityId: user.id,
          ipAddress,
        },
        tx,
      );
      await this.notifications.notify(
        {
          userId: user.id,
          type: 'password_changed',
          title: 'Password changed',
          body: "Your password was changed with a code sent to your phone. If this wasn't you, contact us at once.",
        },
        tx,
      );
    });
    return { message: 'Password set. You can log in with it now.' };
  }

  /** An active saver or Admin by username, email or phone; anyone else is "no match". */
  private async find(identifier: string) {
    const id = identifier.trim();
    const where = id.includes('@')
      ? { email: id.toLowerCase() }
      : PHONE.test(id)
        ? { phone: id }
        : { username: id.toLowerCase() };
    return this.prisma.user.findFirst({
      where: { ...where, status: 'ACTIVE', role: { in: ['SAVER', 'ADMIN'] } },
      select: { id: true, phone: true, phoneVerifiedAt: true },
    });
  }
}
