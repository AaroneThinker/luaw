import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AccessTokenPayload } from '../../common/types/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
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

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditLogsService,
  ) {}

  /** Log in with username + password or email + password. */
  async login(dto: LoginDto, ipAddress?: string): Promise<TokenPair> {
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

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });
    await this.audit.record({
      actorId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ipAddress,
      deviceId: dto.deviceId,
    });

    return this.issueTokens(user.id, randomUUID(), dto.deviceId);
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
        lastLoginAt: true,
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
    const payload: AccessTokenPayload = { sub: userId };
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
