import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'node:crypto';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Money } from '../../common/money/money.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { AuthService, BCRYPT_ROUNDS } from '../auth/auth.service.js';
import {
  CashInHandService,
  cashInHand,
} from '../cash-handovers/cash-in-hand.service.js';
import type {
  ChangePasswordDto,
  CreateAdminDto,
  ListStaffQueryDto,
  UpdateAdminDto,
} from './dto/user.dto.js';

type Db = Prisma.TransactionClient;

/** No 0/O or 1/l/I, so a temporary password read out over the phone isn't mistyped. */
const PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const TEMPORARY_PASSWORD_LENGTH = 12;

const STAFF_SELECT = {
  id: true,
  role: true,
  status: true,
  statusReason: true,
  fullName: true,
  username: true,
  email: true,
  phone: true,
  lastLoginAt: true,
  lockedUntil: true,
  mustChangePassword: true,
  passwordChangedAt: true,
  createdAt: true,
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.UserSelect;

type Staff = Prisma.UserGetPayload<{ select: typeof STAFF_SELECT }>;

/**
 * Staff accounts. The Super Admin adds, edits, suspends, reactivates and
 * deactivates Admins, resets their passwords and unlocks them. Nothing is
 * deleted: a deactivated Admin's records stay, with the reason.
 *
 * Everyone changes their own password here; a temporary password must be
 * changed before anything else works.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
    private readonly auth: AuthService,
    private readonly cash: CashInHandService,
  ) {}

  // ---------- Super Admin: staff accounts ----------

  /** Staff (Super Admins and Admins), A to Z. Savers are under /savers. */
  async list(query: ListStaffQueryDto) {
    const rows = await this.prisma.user.findMany({
      where: {
        role: query.role ?? { in: ['SUPER_ADMIN', 'ADMIN'] },
        status: query.status,
        ...(query.q
          ? {
              OR: [
                { fullName: { contains: query.q } },
                { username: { contains: query.q.toLowerCase() } },
                { phone: { contains: query.q } },
                { email: { contains: query.q.toLowerCase() } },
              ],
            }
          : {}),
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        ...STAFF_SELECT,
        _count: { select: { devices: { where: { status: 'ACTIVE' } } } },
      },
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map(({ _count, ...u }) => ({
        ...toView(u),
        activeDevices: _count.devices,
      })),
    };
  }

  /** One staff member, with their devices and (for Admins) the cash they hold. */
  async get(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
      select: {
        ...STAFF_SELECT,
        devices: {
          select: {
            id: true,
            type: true,
            label: true,
            serialNumber: true,
            status: true,
            lastSeenAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw new NotFoundException('Staff member not found');
    const { devices, ...rest } = user;
    const [totals, places] =
      user.role === 'ADMIN'
        ? await Promise.all([
            this.cash.totals({ agentId: id }),
            this.cash.decimalPlaces(),
          ])
        : [[], new Map<string, number>()];
    return {
      ...toView(rest),
      devices,
      cashInHand: totals.map((t) => {
        const dp = places.get(t.currencyCode) ?? 2;
        return {
          currency: t.currencyCode,
          cashInHand: Money.toApi(cashInHand(t), dp),
          cashInHandFormatted: Money.format(cashInHand(t), dp),
        };
      }),
    };
  }

  /**
   * Adds an Admin with a temporary password, returned only now. They must
   * choose their own at first login.
   */
  async createAdmin(dto: CreateAdminDto, actor: AuthUser) {
    const temporaryPassword = newTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
    const id = await this.unique(() =>
      this.prisma.$transaction(async (tx) => {
        await this.checkUnique(tx, dto);
        const user = await tx.user.create({
          data: {
            role: 'ADMIN',
            status: 'ACTIVE',
            fullName: dto.fullName,
            username: dto.username,
            phone: dto.phone,
            email: dto.email,
            passwordHash,
            mustChangePassword: true,
            createdById: actor.id,
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'user.create',
            entityType: 'user',
            entityId: user.id,
            after: {
              role: 'ADMIN',
              fullName: dto.fullName,
              username: dto.username,
              phone: dto.phone,
              email: dto.email ?? null,
            },
          },
          tx,
        );
        return user.id;
      }),
    );
    return { user: await this.get(id), temporaryPassword };
  }

  async updateAdmin(id: string, dto: UpdateAdminDto, actor: AuthUser) {
    await this.unique(() =>
      this.prisma.$transaction(async (tx) => {
        const before = await this.loadAdmin(tx, id);
        await this.checkUnique(tx, dto, id);
        const data = {
          fullName: dto.fullName,
          username: dto.username,
          phone: dto.phone,
          email: dto.email,
        };
        await tx.user.update({ where: { id }, data });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'user.update',
            entityType: 'user',
            entityId: id,
            before: {
              fullName: before.fullName,
              username: before.username,
              phone: before.phone,
              email: before.email,
            },
            after: data,
          },
          tx,
        );
      }),
    );
    return this.get(id);
  }

  /** Stops an Admin at once: their sessions end and they can't log in. */
  async suspend(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await this.loadAdmin(tx, id);
      await this.move(tx, id, ['ACTIVE'], 'SUSPENDED', reason);
      await this.auth.endAllSessions(id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.suspend',
          entityType: 'user',
          entityId: id,
          before: { status: 'ACTIVE' },
          after: { status: 'SUSPENDED', reason },
        },
        tx,
      );
    });
    return this.get(id);
  }

  async reactivate(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await this.loadAdmin(tx, id);
      await this.move(tx, id, ['SUSPENDED'], 'ACTIVE', null);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.reactivate',
          entityType: 'user',
          entityId: id,
          before: { status: 'SUSPENDED' },
          after: { status: 'ACTIVE' },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Deletes an Admin from use, for good: the account and their devices are
   * deactivated and every session ends. Their records stay. Refused while
   * they still hold collected cash: it must be handed over first.
   */
  async deactivate(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const admin = await this.loadAdmin(tx, id);
      if (admin.status === 'DEACTIVATED') {
        throw new ConflictException('This Admin is already deactivated');
      }
      // No collections or handovers can slip in while we check.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
      const [totals, places] = await Promise.all([
        this.cash.totals({ agentId: id }, tx),
        this.cash.decimalPlaces(tx),
      ]);
      const holding = totals.filter((t) => !cashInHand(t).isZero());
      if (holding.length > 0) {
        const list = holding
          .map(
            (t) =>
              `${t.currencyCode} ${Money.format(cashInHand(t), places.get(t.currencyCode) ?? 2)}`,
          )
          .join(', ');
        throw new ConflictException(
          `This Admin still holds ${list}; record the handover before deactivating them`,
        );
      }
      await this.move(tx, id, ['ACTIVE', 'SUSPENDED'], 'DEACTIVATED', reason);
      const devices = await tx.device.updateMany({
        where: { agentId: id, status: 'ACTIVE' },
        data: {
          status: 'DEACTIVATED',
          deactivatedAt: new Date(),
          deactivatedById: actor.id,
          deactivationReason: 'Admin account deactivated',
          enrollmentCodeHash: null,
          enrollmentExpiresAt: null,
        },
      });
      await this.auth.endAllSessions(id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.deactivate',
          entityType: 'user',
          entityId: id,
          before: { status: admin.status },
          after: {
            status: 'DEACTIVATED',
            reason,
            devicesDeactivated: devices.count,
          },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Gives the Admin a new temporary password (returned only now), unlocks
   * them and ends their sessions.
   */
  async resetPassword(id: string, actor: AuthUser) {
    const temporaryPassword = newTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction(async (tx) => {
      await this.loadAdmin(tx, id);
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      await this.auth.endAllSessions(id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.reset_password',
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
    });
    return { user: await this.get(id), temporaryPassword };
  }

  /** Lifts a lockout after too many failed logins. */
  async unlock(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const admin = await this.loadAdmin(tx, id);
      await tx.user.update({
        where: { id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.unlock',
          entityType: 'user',
          entityId: id,
          before: { lockedUntil: admin.lockedUntil },
        },
        tx,
      );
    });
    return this.get(id);
  }

  // ---------- everyone: own password ----------

  /**
   * Changes the signed-in user's password. Every session ends, including
   * other devices; a fresh token pair for this one comes back.
   */
  async changeOwnPassword(dto: ChangePasswordDto, actor: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { passwordHash: true },
    });
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      await this.audit.record({
        actorId: actor.id,
        action: 'user.password_change_failed',
        entityType: 'user',
        entityId: actor.id,
        deviceId: actor.deviceId,
      });
      throw new BadRequestException('The current password is wrong');
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'The new password must be different from the current one',
      );
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      });
      await this.auth.endAllSessions(actor.id, tx);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'user.change_password',
          entityType: 'user',
          entityId: actor.id,
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    return this.auth.startSession(actor.id, actor.deviceId);
  }

  // ---------- helpers ----------

  /** Only Admin accounts are managed here; Super Admins and savers are not. */
  private async loadAdmin(tx: Db, id: string) {
    const user = await tx.user.findUnique({
      where: { id },
      select: {
        role: true,
        status: true,
        fullName: true,
        username: true,
        phone: true,
        email: true,
        lockedUntil: true,
      },
    });
    if (!user || user.role === 'SAVER') {
      throw new NotFoundException('Staff member not found');
    }
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException(
        "Super Admin accounts can't be changed here",
      );
    }
    return user;
  }

  private async move(
    tx: Db,
    id: string,
    from: ('ACTIVE' | 'SUSPENDED')[],
    to: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED',
    reason: string | null,
  ) {
    const { count } = await tx.user.updateMany({
      where: { id, status: { in: from } },
      data: { status: to, statusReason: reason },
    });
    if (count === 0) {
      const user = await tx.user.findUnique({
        where: { id },
        select: { status: true },
      });
      throw new ConflictException(
        `This Admin is ${user?.status.toLowerCase()}; they can't be made ${to.toLowerCase()}`,
      );
    }
  }

  /** Clear messages for the usual clashes, before the unique indexes catch them. */
  private async checkUnique(
    db: Db,
    dto: { username?: string; phone?: string; email?: string },
    exceptId?: string,
  ) {
    const or = [
      ...(dto.username ? [{ username: dto.username }] : []),
      ...(dto.phone ? [{ phone: dto.phone }] : []),
      ...(dto.email ? [{ email: dto.email }] : []),
    ];
    if (or.length === 0) return;
    const clash = await db.user.findFirst({
      where: { OR: or, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { username: true, phone: true, email: true },
    });
    if (!clash) return;
    if (dto.username && clash.username === dto.username) {
      throw new ConflictException('This username is taken');
    }
    if (dto.phone && clash.phone === dto.phone) {
      throw new ConflictException('This phone number is already registered');
    }
    throw new ConflictException('This email is already registered');
  }

  /** A clash that slipped past checkUnique (two requests at once) is still a 409. */
  private async unique<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(
          'The username, phone or email is already registered',
        );
      }
      throw e;
    }
  }
}

function toView(u: Staff) {
  const locked = u.lockedUntil !== null && u.lockedUntil > new Date();
  return {
    id: u.id,
    role: u.role,
    status: u.status,
    statusReason: u.statusReason,
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    phone: u.phone,
    locked,
    lockedUntil: locked ? u.lockedUntil : null,
    mustChangePassword: u.mustChangePassword,
    passwordChangedAt: u.passwordChangedAt,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    createdBy: u.createdBy,
  };
}

/** 12 characters from an unambiguous alphabet, from a secure random source. */
export function newTemporaryPassword(): string {
  let out = '';
  for (let i = 0; i < TEMPORARY_PASSWORD_LENGTH; i++) {
    out += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return out;
}
