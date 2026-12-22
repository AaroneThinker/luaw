import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { toPage } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type {
  ListDevicesQueryDto,
  NewEnrollmentCodeDto,
  RegisterDeviceDto,
} from './dto/device.dto.js';

type Db = Prisma.TransactionClient;

/** How long a setup code works. */
export const ENROLLMENT_HOURS = 24;
/** No 0/O or 1/I/L, so codes read out over the phone aren't mistyped. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DEVICE_INCLUDE = {
  agent: { select: { id: true, fullName: true, username: true } },
} satisfies Prisma.DeviceInclude;
type DeviceWithAgent = Prisma.DeviceGetPayload<{
  include: typeof DEVICE_INCLUDE;
}>;

const NOT_YOURS =
  'This device is not registered to you or has been deactivated';

/**
 * Phones and smart POS terminals registered to Admins.
 *
 * Linking: the Super Admin registers a device and gets a one-time setup
 * code. The Admin logs in on the device once with it; the device then gets a
 * secret it keeps in secure storage and sends with every later login. Only
 * SHA-256 hashes of codes and secrets are stored.
 *
 * Deactivating a device revokes its sessions; the login guard checks the
 * device on every request, so a lost device is locked out at once.
 */
@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  /** Registers a device for an Admin. The setup code is shown only in this response. */
  async register(dto: RegisterDeviceDto, actor: AuthUser) {
    await this.checkAgent(dto.agentId);
    const taken = await this.prisma.device.findUnique({
      where: { serialNumber: dto.serialNumber },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        'A device with this serial number is already registered',
      );
    }

    const details = {
      agentId: dto.agentId,
      type: dto.type,
      serialNumber: dto.serialNumber,
      vendor: dto.vendor,
      model: dto.model,
      label: dto.label,
    };
    const code = newEnrollmentCode();
    const expiresAt = enrollmentExpiry();
    try {
      const device = await this.prisma.$transaction(async (tx) => {
        const created = await tx.device.create({
          data: {
            ...details,
            registeredById: actor.id,
            enrollmentCodeHash: sha256(code),
            enrollmentExpiresAt: expiresAt,
          },
          include: DEVICE_INCLUDE,
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'device.register',
            entityType: 'device',
            entityId: created.id,
            after: details,
          },
          tx,
        );
        return created;
      });
      return {
        ...toView(device),
        enrollmentCode: code,
        enrollmentExpiresAt: expiresAt,
      };
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          'A device with this serial number is already registered',
        );
      }
      throw e;
    }
  }

  /** Devices, newest first. Admins see only their own. */
  async list(query: ListDevicesQueryDto, actor: AuthUser) {
    const rows = await this.prisma.device.findMany({
      where: {
        agentId: actor.role === 'SUPER_ADMIN' ? query.agentId : actor.id,
        status: query.status,
        type: query.type,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: DEVICE_INCLUDE,
    });
    const page = toPage(rows, query.limit);
    return { nextCursor: page.nextCursor, items: page.items.map(toView) };
  }

  async get(id: string, actor: AuthUser) {
    const device = await this.prisma.device.findFirst({
      where: { id, ...this.ownOnly(actor) },
      include: DEVICE_INCLUDE,
    });
    if (!device) throw new NotFoundException('Device not found');
    return toView(device);
  }

  /**
   * Deactivates a lost or retired device: its sessions end and it can't log
   * in or record anything. The Super Admin can deactivate any device; an
   * Admin can report their own as lost.
   */
  async deactivate(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.device.updateMany({
        where: { id, status: 'ACTIVE', ...this.ownOnly(actor) },
        data: {
          status: 'DEACTIVATED',
          deactivatedAt: new Date(),
          deactivatedById: actor.id,
          deactivationReason: reason,
        },
      });
      if (count === 0) {
        const device = await tx.device.findFirst({
          where: { id, ...this.ownOnly(actor) },
          select: { status: true },
        });
        if (!device) throw new NotFoundException('Device not found');
        throw new ConflictException('This device is already deactivated');
      }
      await this.revokeSessions(tx, id);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'device.deactivate',
          entityType: 'device',
          entityId: id,
          before: { status: 'ACTIVE' },
          after: { status: 'DEACTIVATED', reason },
        },
        tx,
      );
    });
    return this.get(id, actor);
  }

  /**
   * Issues a new setup code. The device must be linked again with it: its
   * old secret stops working and its sessions end. Also brings a
   * deactivated device back, or hands it to another Admin.
   */
  async newEnrollmentCode(
    id: string,
    dto: NewEnrollmentCodeDto,
    actor: AuthUser,
  ) {
    if (dto.agentId) await this.checkAgent(dto.agentId);
    const code = newEnrollmentCode();
    const expiresAt = enrollmentExpiry();

    const device = await this.prisma.$transaction(async (tx) => {
      const before = await tx.device.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Device not found');
      const after = await tx.device.update({
        where: { id },
        data: {
          agentId: dto.agentId ?? before.agentId,
          status: 'ACTIVE',
          enrollmentCodeHash: sha256(code),
          enrollmentExpiresAt: expiresAt,
          secretHash: null,
          enrolledAt: null,
          deactivatedAt: null,
          deactivatedById: null,
          deactivationReason: null,
        },
        include: DEVICE_INCLUDE,
      });
      await this.revokeSessions(tx, id);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'device.new_enrollment_code',
          entityType: 'device',
          entityId: id,
          before: { agentId: before.agentId, status: before.status },
          after: { agentId: after.agentId, status: 'ACTIVE' },
        },
        tx,
      );
      return after;
    });
    return {
      ...toView(device),
      enrollmentCode: code,
      enrollmentExpiresAt: expiresAt,
    };
  }

  /**
   * Login with a setup code: links the device to the Admin and returns the
   * device secret, once. The code works only once, only for the Admin it was
   * issued to, and only before it expires.
   */
  async enroll(code: string, userId: string) {
    const invalid = new UnauthorizedException(
      'This setup code is not valid for you, has been used or has expired',
    );
    const codeHash = sha256(code);
    const device = await this.prisma.device.findUnique({
      where: { enrollmentCodeHash: codeHash },
      select: { id: true },
    });
    if (!device) throw invalid;

    const secret = randomBytes(32).toString('base64url');
    const now = new Date();
    // Conditional on the code still being there, so it can't be used twice.
    const { count } = await this.prisma.device.updateMany({
      where: {
        id: device.id,
        enrollmentCodeHash: codeHash,
        agentId: userId,
        status: 'ACTIVE',
        enrollmentExpiresAt: { gt: now },
      },
      data: {
        secretHash: sha256(secret),
        enrolledAt: now,
        lastSeenAt: now,
        enrollmentCodeHash: null,
        enrollmentExpiresAt: null,
        // A new install: a fingerprint key from the old one no longer applies.
        biometricPublicKey: null,
        biometricKeyAddedAt: null,
        challengeHash: null,
        challengeExpiresAt: null,
      },
    });
    if (count === 0) throw invalid;
    return { deviceId: device.id, secret };
  }

  /** Login from a linked device: its id and secret must match, and it must be the Admin's and active. */
  async verifyLogin(deviceId: string, secret: string, userId: string) {
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, agentId: userId, status: 'ACTIVE' },
      select: { id: true, secretHash: true },
    });
    if (
      !device?.secretHash ||
      !hashesMatch(device.secretHash, sha256(secret))
    ) {
      throw new UnauthorizedException(NOT_YOURS);
    }
    await this.prisma.device.update({
      where: { id: deviceId },
      data: { lastSeenAt: new Date() },
    });
  }

  /**
   * PIN and fingerprint login: the device id and secret say who is logging
   * in. Returns the device's Admin and its fingerprint key, if any.
   */
  async authenticate(deviceId: string, secret: string) {
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, status: 'ACTIVE' },
      select: {
        id: true,
        agentId: true,
        secretHash: true,
        biometricPublicKey: true,
      },
    });
    if (
      !device?.secretHash ||
      !hashesMatch(device.secretHash, sha256(secret))
    ) {
      throw new UnauthorizedException(
        'This device is not linked or has been deactivated. Log in with your password.',
      );
    }
    return {
      id: device.id,
      agentId: device.agentId,
      biometricPublicKey: device.biometricPublicKey,
    };
  }

  /**
   * The device of a session, while it belongs to the user and is active
   * (null otherwise), with when it last made a request. Used on token refresh.
   */
  async sessionDevice(deviceId: string, userId: string) {
    return this.prisma.device.findFirst({
      where: { id: deviceId, agentId: userId, status: 'ACTIVE' },
      select: { id: true, lastSeenAt: true },
    });
  }

  /**
   * Field work (registrations, collections) must come from a device that is
   * registered to this Admin and not deactivated. Marks the device as seen.
   */
  async assertUsable(deviceId: string, agentId: string, db: Db = this.prisma) {
    const { count } = await db.device.updateMany({
      where: { id: deviceId, agentId, status: 'ACTIVE' },
      data: { lastSeenAt: new Date() },
    });
    if (count === 0) throw new ForbiddenException(NOT_YOURS);
  }

  // ---------- helpers ----------

  private ownOnly(actor: AuthUser) {
    return actor.role === 'SUPER_ADMIN' ? {} : { agentId: actor.id };
  }

  /** Devices are for staff: an active Admin or Super Admin. */
  private async checkAgent(agentId: string) {
    const agent = await this.prisma.user.findFirst({
      where: {
        id: agentId,
        role: { in: ['ADMIN', 'SUPER_ADMIN'] },
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    if (!agent) {
      throw new BadRequestException(
        'agentId must be an active Admin or Super Admin',
      );
    }
  }

  private async revokeSessions(tx: Db, deviceId: string) {
    await tx.refreshToken.updateMany({
      where: { deviceId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

/** 8 characters from an unambiguous alphabet, e.g. K7MQ2XPA. */
export function newEnrollmentCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const hashesMatch = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const enrollmentExpiry = () =>
  new Date(Date.now() + ENROLLMENT_HOURS * 3_600_000);

/** What the API shows about a device: never the code or secret hashes. */
function toView(d: DeviceWithAgent) {
  return {
    id: d.id,
    type: d.type,
    serialNumber: d.serialNumber,
    vendor: d.vendor,
    model: d.model,
    label: d.label,
    status: d.status,
    agent: d.agent,
    linked: d.secretHash !== null,
    biometricLogin: d.biometricPublicKey !== null,
    enrolledAt: d.enrolledAt,
    setupCodePending:
      d.enrollmentCodeHash !== null &&
      d.enrollmentExpiresAt !== null &&
      d.enrollmentExpiresAt > new Date(),
    lastSeenAt: d.lastSeenAt,
    deactivatedAt: d.deactivatedAt,
    deactivationReason: d.deactivationReason,
    createdAt: d.createdAt,
  };
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
