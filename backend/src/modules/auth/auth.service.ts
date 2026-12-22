import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AccessTokenPayload } from '../../common/types/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { idleMessage, isIdle } from '../../common/security/device-idle.js';
import { DevicesService } from '../devices/devices.service.js';
import type { LoginDto } from './dto/login.dto.js';

export const BCRYPT_ROUNDS = 12;

// Compared against when no user matches, so an unknown username takes as long
// as a wrong password and the response time doesn't reveal who is registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
}

export interface LoginResult extends TokenPair {
  /** Only on the login that links a new device: keep the secret in secure storage. */
  device?: { id: string; secret: string };
  /** A temporary password: send the user to choose their own before anything else. */
  mustChangePassword: boolean;
  /** An Admin on a linked device with no PIN yet: send them to choose one (PUT /auth/pin). */
  mustSetPin: boolean;
  /** On a linked device: lock the app after this many minutes without use, as the server does. */
  idleMinutes?: number;
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditLogsService,
    private readonly devices: DevicesService,
  ) {}

  /**
   * Log in with username + password or email + password. Staff on a phone
   * or POS terminal also send the device: its setup code the first time,
   * then its id and secret.
   */
  async login(dto: LoginDto, ipAddress?: string): Promise<LoginResult> {
    const identifier = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: identifier.includes('@')
        ? { email: identifier.toLowerCase() }
        : { username: identifier.toLowerCase() },
    });

    const passwordOk = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    if (!user) {
      throw new UnauthorizedException('Wrong username, email or password');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException(
        'Account locked after too many failed attempts. Try again later.',
      );
    }

    if (!passwordOk) {
      await this.recordFailedAttempt(
        user.id,
        user.failedLoginAttempts,
        ipAddress,
      );
      throw new UnauthorizedException('Wrong username, email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        user.status === 'PENDING'
          ? 'Your registration is waiting for approval'
          : 'Account is not active',
      );
    }

    // The password was right, so a device problem doesn't count as a
    // failed attempt; it is audited instead.
    let linked: { deviceId: string; secret: string } | undefined;
    let deviceId: string | undefined;
    if (dto.enrollmentCode || dto.deviceId) {
      if (user.role === 'SAVER') {
        throw new BadRequestException(
          'Only staff log in with a registered device',
        );
      }
      if (dto.enrollmentCode && dto.deviceId) {
        throw new BadRequestException(
          'Send either a setup code or a device id, not both',
        );
      }
      try {
        if (dto.enrollmentCode) {
          linked = await this.devices.enroll(dto.enrollmentCode, user.id);
          deviceId = linked.deviceId;
        } else {
          await this.devices.verifyLogin(
            dto.deviceId!,
            dto.deviceSecret ?? '',
            user.id,
          );
          deviceId = dto.deviceId;
        }
      } catch (e) {
        await this.audit.record({
          actorId: user.id,
          action: 'auth.device_refused',
          entityType: 'user',
          entityId: user.id,
          ipAddress,
          deviceId: dto.deviceId,
        });
        throw e;
      }
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        // The password works again after too many wrong PINs.
        pinFailedAttempts: 0,
        lastLoginAt: new Date(),
      },
    });
    await this.audit.record({
      actorId: user.id,
      action: linked ? 'auth.login_device_linked' : 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ipAddress,
      deviceId,
    });

    const tokens = await this.issueTokens(user.id, randomUUID(), deviceId);
    const result: LoginResult = {
      ...tokens,
      mustChangePassword: user.mustChangePassword,
      mustSetPin:
        user.role === 'ADMIN' && deviceId !== undefined && !user.pinSetAt,
      ...(deviceId && { idleMinutes: this.deviceIdleMinutes }),
    };
    return linked
      ? { ...result, device: { id: linked.deviceId, secret: linked.secret } }
      : result;
  }

  /** Minutes without a request before sessions on a device lock (DEVICE_IDLE_MINUTES). */
  get deviceIdleMinutes(): number {
    return this.config.get<number>('DEVICE_IDLE_MINUTES', 15);
  }

  /** A new login session (token pair), e.g. after a password change. */
  startSession(userId: string, deviceId?: string): Promise<TokenPair> {
    return this.issueTokens(userId, randomUUID(), deviceId);
  }

  /** Ends every session of the user: their refresh tokens stop working. */
  async endAllSessions(
    userId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    await db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Swaps a refresh token for a new pair. Each refresh token works once. If a
   * used token comes back, someone copied it, so every token from that login
   * is revoked and the user must log in again.
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { status: true } } },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (stored.usedAt) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException(
        'Refresh token reused; please log in again',
      );
    }

    if (stored.user.status !== 'ACTIVE') {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Account is not active');
    }

    if (stored.deviceId) {
      const device = await this.devices.sessionDevice(
        stored.deviceId,
        stored.userId,
      );
      if (!device) {
        await this.revokeFamily(stored.familyId);
        throw new UnauthorizedException('This device has been deactivated');
      }
      // Left unused too long: unlock with the PIN or fingerprint instead.
      if (isIdle(device.lastSeenAt, this.deviceIdleMinutes)) {
        await this.revokeFamily(stored.familyId);
        throw new UnauthorizedException(idleMessage(this.deviceIdleMinutes));
      }
    }

    // Conditional update so two concurrent refreshes can't both succeed.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException(
        'Refresh token reused; please log in again',
      );
    }

    return this.issueTokens(
      stored.userId,
      stored.familyId,
      stored.deviceId ?? undefined,
    );
  }

  /** Ends the session the refresh token belongs to. */
  async logout(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  async me(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        fullName: true,
        username: true,
        email: true,
        phone: true,
        phoneVerifiedAt: true,
        lastLoginAt: true,
        mustChangePassword: true,
        pinSetAt: true,
      },
    });
  }

  private async recordFailedAttempt(
    userId: string,
    previousAttempts: number,
    ipAddress?: string,
  ) {
    const maxAttempts = this.config.get<number>('AUTH_MAX_FAILED_ATTEMPTS', 5);
    const lockMinutes = this.config.get<number>('AUTH_LOCKOUT_MINUTES', 15);
    const attempts = previousAttempts + 1;
    const lock = attempts >= maxAttempts;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: lock ? 0 : attempts,
        lockedUntil: lock
          ? new Date(Date.now() + lockMinutes * 60_000)
          : undefined,
      },
    });
    await this.audit.record({
      actorId: userId,
      action: lock ? 'auth.locked' : 'auth.login_failed',
      entityType: 'user',
      entityId: userId,
      ipAddress,
    });
  }

  private async issueTokens(
    userId: string,
    familyId: string,
    deviceId?: string,
  ): Promise<TokenPair> {
    const payload: AccessTokenPayload = deviceId
      ? { sub: userId, did: deviceId }
      : { sub: userId };
    const accessToken = await this.jwt.signAsync(payload);

    const refreshToken = randomBytes(48).toString('base64url');
    const ttlDays = this.config.get<number>('JWT_REFRESH_TTL_DAYS', 30);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        deviceId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
      },
    });

    return { accessToken, refreshToken, tokenType: 'Bearer' };
  }

  private async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
