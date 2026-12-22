import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import type { AuthUser } from '../../common/types/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import {
  AuthService,
  BCRYPT_ROUNDS,
  type LoginResult,
} from '../auth/auth.service.js';
import { DevicesService, sha256 } from '../devices/devices.service.js';
import type {
  BiometricKeyDto,
  BiometricLoginDto,
  DeviceCredentialsDto,
  PinLoginDto,
  SetPinDto,
} from './dto/pin.dto.js';
import { weakPinReason } from './pin-rules.js';

/** Wrong PINs in a row before only a password login works. */
export const PIN_MAX_TRIES = 5;
/** How long a fingerprint login challenge works. */
export const CHALLENGE_TTL_MS = 2 * 60_000;

const TOO_MANY_PINS =
  'Too many wrong PINs. Log in with your password to use your PIN again.';

/**
 * Quick login for staff on their linked phone or POS terminal.
 *
 * PIN: 6 digits, one per staff member, chosen after a password login and
 * required for Admins. It only works together with a linked device's id and
 * secret, so a PIN alone is no use. After 5 wrong PINs in a row only the
 * password works; a password login clears the count.
 *
 * Fingerprint / Face ID: the app makes an EC P-256 key pair in the device's
 * secure hardware, unlocked only by the biometric check, and registers the
 * public key with the PIN. To log in it asks for a one-time challenge and
 * signs it; the server checks the signature, so a modified app can't skip
 * the fingerprint. Linking the device again removes the key.
 */
@Injectable()
export class PinLoginService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly devices: DevicesService,
    private readonly audit: AuditLogsService,
  ) {}

  /** Choose or change your PIN. Needs your password. */
  async setPin(dto: SetPinDto, actor: AuthUser, ipAddress?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { role: true, passwordHash: true, phone: true, pinSetAt: true },
    });
    if (user.role === 'SAVER') {
      throw new ForbiddenException('PIN login is for staff on a linked device');
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      await this.audit.record({
        actorId: actor.id,
        action: 'auth.pin_change_failed',
        entityType: 'user',
        entityId: actor.id,
        ipAddress,
        deviceId: actor.deviceId,
      });
      throw new BadRequestException('The password is wrong');
    }
    const weak = weakPinReason(dto.pin, user.phone);
    if (weak) {
      throw new BadRequestException(
        `This PIN is too easy to guess: ${weak}. Choose another.`,
      );
    }

    const pinHash = await bcrypt.hash(dto.pin, BCRYPT_ROUNDS);
    const pinSetAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: { pinHash, pinSetAt, pinFailedAttempts: 0 },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: user.pinSetAt ? 'auth.pin_changed' : 'auth.pin_set',
          entityType: 'user',
          entityId: actor.id,
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    return { pinSetAt };
  }

  /** Log in on a linked device with its id, its secret and the PIN. */
  async pinLogin(dto: PinLoginDto, ipAddress?: string): Promise<LoginResult> {
    const device = await this.devices.authenticate(
      dto.deviceId,
      dto.deviceSecret,
    );
    const user = await this.loginUser(device.agentId);
    if (!user.pinHash) {
      throw new UnauthorizedException(
        'No PIN is set for this account. Log in with your password.',
      );
    }
    await this.checkPin(user.id, user.pinHash, dto.pin, {
      ipAddress,
      deviceId: device.id,
      error: (m) => new UnauthorizedException(m),
    });
    return this.finishLogin(user, device.id, 'auth.login_pin', ipAddress);
  }

  /** Turn on fingerprint / Face ID login for the device of this session. */
  async addBiometricKey(
    dto: BiometricKeyDto,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    if (!actor.deviceId) {
      throw new BadRequestException(
        'Turn on fingerprint login from the linked device itself',
      );
    }
    assertP256Key(dto.publicKey);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { pinHash: true },
    });
    if (!user.pinHash) {
      throw new BadRequestException(
        'Choose a PIN before turning on fingerprint login',
      );
    }
    await this.checkPin(actor.id, user.pinHash, dto.pin, {
      ipAddress,
      deviceId: actor.deviceId,
      error: (m) => new BadRequestException(m),
    });

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id: actor.deviceId },
        data: {
          biometricPublicKey: dto.publicKey,
          biometricKeyAddedAt: now,
          challengeHash: null,
          challengeExpiresAt: null,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'device.biometric_on',
          entityType: 'device',
          entityId: actor.deviceId,
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    return { biometricLogin: true, addedAt: now };
  }

  /** Turn off fingerprint / Face ID login for the device of this session. */
  async removeBiometricKey(actor: AuthUser, ipAddress?: string) {
    if (!actor.deviceId) {
      throw new BadRequestException(
        'Turn off fingerprint login from the linked device itself',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id: actor.deviceId },
        data: {
          biometricPublicKey: null,
          biometricKeyAddedAt: null,
          challengeHash: null,
          challengeExpiresAt: null,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'device.biometric_off',
          entityType: 'device',
          entityId: actor.deviceId,
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
  }

  /** A one-time challenge for the device to sign. A new one replaces the last. */
  async biometricChallenge(dto: DeviceCredentialsDto) {
    const device = await this.devices.authenticate(
      dto.deviceId,
      dto.deviceSecret,
    );
    if (!device.biometricPublicKey) {
      throw new UnauthorizedException(
        'Fingerprint login is not turned on for this device. Log in with your PIN.',
      );
    }
    const challenge = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
    await this.prisma.device.update({
      where: { id: device.id },
      data: { challengeHash: sha256(challenge), challengeExpiresAt: expiresAt },
    });
    return { challenge, expiresAt };
  }

  /** Log in with the challenge signed by the key behind the fingerprint check. */
  async biometricLogin(
    dto: BiometricLoginDto,
    ipAddress?: string,
  ): Promise<LoginResult> {
    const device = await this.devices.authenticate(
      dto.deviceId,
      dto.deviceSecret,
    );
    // Taken before checking the signature, so each challenge is tried once.
    const { count } = await this.prisma.device.updateMany({
      where: {
        id: device.id,
        challengeHash: sha256(dto.challenge),
        challengeExpiresAt: { gt: new Date() },
      },
      data: { challengeHash: null, challengeExpiresAt: null },
    });
    if (count === 0 || !device.biometricPublicKey) {
      throw new UnauthorizedException(
        'This challenge has expired or was already used. Ask for a new one.',
      );
    }
    if (!signatureOk(device.biometricPublicKey, dto.challenge, dto.signature)) {
      await this.audit.record({
        actorId: device.agentId,
        action: 'auth.biometric_failed',
        entityType: 'user',
        entityId: device.agentId,
        ipAddress,
        deviceId: device.id,
      });
      throw new UnauthorizedException(
        'Fingerprint check failed. Log in with your PIN.',
      );
    }
    const user = await this.loginUser(device.agentId);
    return this.finishLogin(user, device.id, 'auth.login_biometric', ipAddress);
  }

  // ---------- helpers ----------

  /** The device's staff member, if they may log in now. */
  private async loginUser(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        pinHash: true,
        pinSetAt: true,
        lockedUntil: true,
        mustChangePassword: true,
      },
    });
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException(
        'Account locked after too many failed attempts. Try again later.',
      );
    }
    return user;
  }

  /**
   * Checks a PIN. Each try is counted before comparing, so guesses sent at
   * the same time can't get past the limit; a right PIN clears the count.
   */
  private async checkPin(
    userId: string,
    pinHash: string,
    pin: string,
    opts: {
      ipAddress?: string;
      deviceId?: string;
      error: (message: string) => Error;
    },
  ) {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, pinFailedAttempts: { lt: PIN_MAX_TRIES } },
      data: { pinFailedAttempts: { increment: 1 } },
    });
    if (count === 0) throw opts.error(TOO_MANY_PINS);

    if (await bcrypt.compare(pin, pinHash)) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { pinFailedAttempts: 0 },
      });
      return;
    }

    const { pinFailedAttempts } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { pinFailedAttempts: true },
    });
    const left = PIN_MAX_TRIES - pinFailedAttempts;
    await this.audit.record({
      actorId: userId,
      action: left > 0 ? 'auth.pin_failed' : 'auth.pin_locked',
      entityType: 'user',
      entityId: userId,
      ipAddress: opts.ipAddress,
      deviceId: opts.deviceId,
    });
    throw opts.error(
      left > 0
        ? `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left.`
        : TOO_MANY_PINS,
    );
  }

  private async finishLogin(
    user: {
      id: string;
      role: string;
      pinSetAt: Date | null;
      mustChangePassword: boolean;
    },
    deviceId: string,
    action: string,
    ipAddress?: string,
  ): Promise<LoginResult> {
    const now = new Date();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
    });
    await this.prisma.device.update({
      where: { id: deviceId },
      data: { lastSeenAt: now },
    });
    await this.audit.record({
      actorId: user.id,
      action,
      entityType: 'user',
      entityId: user.id,
      ipAddress,
      deviceId,
    });
    const tokens = await this.auth.startSession(user.id, deviceId);
    return {
      ...tokens,
      mustChangePassword: user.mustChangePassword,
      mustSetPin: user.role === 'ADMIN' && !user.pinSetAt,
      idleMinutes: this.auth.deviceIdleMinutes,
    };
  }
}

/** Only EC P-256 public keys (SPKI, DER, base64): what Android Keystore and the iOS Secure Enclave make. */
function assertP256Key(publicKey: string) {
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });
    if (
      key.asymmetricKeyType === 'ec' &&
      key.asymmetricKeyDetails?.namedCurve === 'prime256v1'
    ) {
      return;
    }
  } catch {
    // falls through
  }
  throw new BadRequestException(
    'publicKey must be an EC P-256 public key (SPKI, DER, base64)',
  );
}

function signatureOk(publicKey: string, challenge: string, signature: string) {
  try {
    return verify(
      'sha256',
      Buffer.from(challenge, 'utf8'),
      { key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' },
      Buffer.from(signature, 'base64'),
    );
  } catch {
    return false;
  }
}
