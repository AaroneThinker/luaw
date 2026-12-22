import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { OtpService } from './otp.service.js';

/** Whose phone is being confirmed, and how they may be found. */
export type PhoneTarget =
  /** The signed-in user's own phone. */
  | { kind: 'self'; userId: string }
  /** A saver's phone, by staff in the field or at the office. */
  | { kind: 'saver'; userId: string }
  /** A saver who signed up from the app and is waiting for approval. */
  | { kind: 'sign-up'; userId: string };

/** Who is asking: for the audit trail. */
export interface Requester {
  actorId?: string;
  ipAddress?: string;
  deviceId?: string;
}

const WHERE: Record<PhoneTarget['kind'], Prisma.UserWhereInput> = {
  self: {},
  saver: { role: 'SAVER', status: { in: ['ACTIVE', 'PENDING'] } },
  'sign-up': { role: 'SAVER', status: 'PENDING' },
};

/**
 * Confirming a phone number with an SMS code: the code goes to the number
 * on record, and typing it back proves the number reaches this person.
 * Sets phoneVerifiedAt. Approvers see it; it doesn't block approval.
 */
@Injectable()
export class PhoneVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly audit: AuditLogsService,
  ) {}

  /** Sends a code to the target's phone. */
  async send(target: PhoneTarget) {
    const user = await this.load(target);
    return this.otp.issue(user, 'PHONE_VERIFICATION');
  }

  /** Checks the code and marks the phone confirmed. */
  async confirm(target: PhoneTarget, code: string, by: Requester) {
    const user = await this.load(target);
    const codeId = await this.otp.check(user, 'PHONE_VERIFICATION', code);
    const verifiedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.otp.consume(codeId, tx);
      await tx.user.update({
        where: { id: user.id },
        data: { phoneVerifiedAt: verifiedAt },
      });
      await this.audit.record(
        {
          actorId: by.actorId ?? user.id,
          action: 'user.phone_verified',
          entityType: 'user',
          entityId: user.id,
          after: { phone: user.phone },
          ipAddress: by.ipAddress,
          deviceId: by.deviceId,
        },
        tx,
      );
    });
    return {
      phone: user.phone,
      phoneVerified: true,
      phoneVerifiedAt: verifiedAt,
    };
  }

  private async load(target: PhoneTarget) {
    const user = await this.prisma.user.findFirst({
      where: { id: target.userId, ...WHERE[target.kind] },
      select: { id: true, phone: true, phoneVerifiedAt: true },
    });
    if (!user) {
      throw new NotFoundException(
        target.kind === 'self' ? 'User not found' : 'Saver not found',
      );
    }
    if (user.phoneVerifiedAt) {
      throw new ConflictException('This phone number is already confirmed');
    }
    return user;
  }
}
