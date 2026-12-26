import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomInt } from 'node:crypto';
import { toPage } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { BCRYPT_ROUNDS } from '../auth/auth.service.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { photoUrl } from './saver-photos.service.js';
import type {
  CreateSaverDto,
  ListSaversQueryDto,
  SaverDetailsDto,
  SelfRegisterDto,
} from './dto/saver.dto.js';

type Db = Prisma.TransactionClient;

/** Tries when a generated customer number happens to be taken already. */
const MAX_NUMBER_ATTEMPTS = 3;

/** Fields a list or search returns for each saver. */
const SUMMARY_SELECT = {
  id: true,
  status: true,
  fullName: true,
  username: true,
  phone: true,
  createdAt: true,
  saverProfile: { select: { customerNumber: true, area: true } },
} satisfies Prisma.UserSelect;

/**
 * Savers: registration (by an Admin on the web or in the field, or by the
 * saver from the mobile app), approval of self-registrations, search and
 * card lookup, extra currency accounts and NFC card links.
 *
 * Every change runs in one transaction with its audit log row.
 */
@Injectable()
export class SaversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly audit: AuditLogsService,
    private readonly devices: DevicesService,
    private readonly notifications: NotificationsService,
    private readonly otp: OtpService,
  ) {}

  /**
   * An Admin or Super Admin registers a saver, who is active straight away.
   * With an idempotency key, sending the same registration again (offline
   * sync retrying) returns the saver saved the first time.
   */
  async register(dto: CreateSaverDto, actor: AuthUser) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.saverProfile.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        select: { userId: true, registeredById: true },
      });
      if (existing) {
        if (existing.registeredById !== actor.id) {
          throw new ConflictException(
            'This idempotency key was already used by someone else',
          );
        }
        return this.detail(existing.userId);
      }
    }

    const preferred = await this.checkCurrencies(dto);
    if (actor.deviceId) {
      await this.devices.assertUsable(actor.deviceId, actor.id);
    }
    // Admin-registered savers get no password yet: they set one with an SMS
    // code (forgot password) before their first login. This hash matches nothing.
    const passwordHash = await bcrypt.hash(
      randomBytes(32).toString('hex'),
      BCRYPT_ROUNDS,
    );

    const userId = await this.createWithNumbers(async (tx, numbers) => {
      await this.checkUnique(tx, dto);
      const now = new Date();
      const user = await tx.user.create({
        data: {
          role: 'SAVER',
          status: 'ACTIVE',
          fullName: dto.fullName,
          username: dto.username ?? numbers.customerNumber.toLowerCase(),
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          createdById: actor.id,
          saverProfile: {
            create: {
              ...this.profileData(dto, numbers, preferred),
              area: dto.area,
              nfcCardUid: dto.nfcCardUid,
              registeredById: actor.id,
              approvedById: actor.id,
              approvedAt: now,
              latitude: dto.latitude,
              longitude: dto.longitude,
              idempotencyKey: dto.idempotencyKey,
              deviceId: actor.deviceId,
              registeredAt: dto.registeredAt
                ? new Date(dto.registeredAt)
                : undefined,
            },
          },
        },
      });
      await this.openAccounts(tx, user.id, dto.currencies, numbers);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'saver.register',
          entityType: 'user',
          entityId: user.id,
          after: this.auditDetails(dto, numbers.customerNumber),
          deviceId: actor.deviceId,
          latitude: dto.latitude?.toString(),
          longitude: dto.longitude?.toString(),
        },
        tx,
      );
      return user.id;
    });

    return this.detail(userId);
  }

  /**
   * A saver signs up from the mobile app. They can't log in until approved.
   * A code to confirm their phone is sent at once.
   */
  async selfRegister(dto: SelfRegisterDto, ipAddress?: string) {
    const preferred = await this.checkCurrencies(dto);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const created = await this.createWithNumbers(async (tx, numbers) => {
      await this.checkUnique(tx, dto);
      const user = await tx.user.create({
        data: {
          role: 'SAVER',
          status: 'PENDING',
          fullName: dto.fullName,
          username: dto.username,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          saverProfile: {
            create: this.profileData(dto, numbers, preferred),
          },
        },
      });
      await this.openAccounts(tx, user.id, dto.currencies, numbers);
      await this.audit.record(
        {
          actorId: user.id,
          action: 'saver.self_register',
          entityType: 'user',
          entityId: user.id,
          after: this.auditDetails(dto, numbers.customerNumber),
          ipAddress,
        },
        tx,
      );
      const code = await this.otp.issue(
        { id: user.id, phone: dto.phone },
        'PHONE_VERIFICATION',
        tx,
      );
      return { id: user.id, code };
    });

    return {
      id: created.id,
      status: 'PENDING' as const,
      message:
        'Registration received. Enter the code sent to your phone, then log in once an administrator approves it.',
      // POST /savers/register/:id/phone-verification/confirm with the code.
      phoneVerification: created.code,
    };
  }

  /** Savers, newest first. Search by name, phone, username, email, or an exact customer or account number. */
  async list(query: ListSaversQueryDto) {
    const where: Prisma.UserWhereInput = { role: 'SAVER' };
    if (query.status) where.status = query.status;
    if (query.q) {
      const exact = query.q.toUpperCase();
      where.OR = [
        { fullName: { contains: query.q } },
        { phone: { contains: query.q } },
        { username: { contains: query.q.toLowerCase() } },
        { email: { contains: query.q.toLowerCase() } },
        { saverProfile: { customerNumber: exact } },
        { accounts: { some: { accountNumber: exact } } },
      ];
    }

    const rows = await this.prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: SUMMARY_SELECT,
    });

    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map(({ saverProfile, ...u }) => ({
        ...u,
        customerNumber: saverProfile?.customerNumber ?? null,
        area: saverProfile?.area ?? null,
      })),
    };
  }

  /** Finds a saver from what is on their savings card: QR code, NFC UID, customer or account number. */
  async lookup(code: string) {
    const exact = code.toUpperCase();
    const profile = await this.prisma.saverProfile.findFirst({
      where: {
        OR: [
          { qrCode: code },
          { nfcCardUid: exact },
          { customerNumber: exact },
        ],
      },
      select: { userId: true },
    });
    if (profile) return this.detail(profile.userId);

    const account = await this.prisma.account.findFirst({
      where: { accountNumber: exact, owner: { role: 'SAVER' } },
      select: { ownerId: true },
    });
    if (account) return this.detail(account.ownerId);

    throw new NotFoundException('No saver matches this card');
  }

  /** What the saver's own card shows: the QR code is only for finding them. */
  async card(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: 'SAVER' },
      select: {
        fullName: true,
        saverProfile: { select: { customerNumber: true, qrCode: true } },
      },
    });
    const p = user?.saverProfile;
    if (!user || !p?.qrCode) throw new NotFoundException('No savings card');
    return {
      fullName: user.fullName,
      customerNumber: p.customerNumber,
      qrCode: p.qrCode,
    };
  }

  /** One saver's details, with their accounts and balances. */
  async detail(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: 'SAVER' },
      include: { saverProfile: true },
    });
    if (!user) throw new NotFoundException('Saver not found');
    const p = user.saverProfile;

    return {
      id: user.id,
      status: user.status,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      phone: user.phone,
      phoneVerified: user.phoneVerifiedAt !== null,
      createdAt: user.createdAt,
      customerNumber: p?.customerNumber ?? null,
      qrCode: p?.qrCode ?? null,
      nfcCardUid: p?.nfcCardUid ?? null,
      nationalId: p?.nationalId ?? null,
      area: p?.area ?? null,
      photoUrl: photoUrl(user.id, 'photo', p?.photoKey),
      nationalIdPhotoUrl: photoUrl(user.id, 'id-photo', p?.nationalIdPhotoKey),
      nextOfKin: {
        name: p?.nextOfKinName ?? null,
        phone: p?.nextOfKinPhone ?? null,
        relationship: p?.nextOfKinRelationship ?? null,
      },
      preferredCurrency: p?.preferredCurrencyCode ?? null,
      registeredById: p?.registeredById ?? null,
      registeredAt: p?.registeredAt ?? null,
      approvedById: p?.approvedById ?? null,
      approvedAt: p?.approvedAt ?? null,
      accounts: await this.accounts.forOwner(user.id),
    };
  }

  /** Approves a self-registration. The saver can log in from now on. */
  async approve(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await this.moveFromPending(tx, id, 'ACTIVE');
      await tx.saverProfile.update({
        where: { userId: id },
        data: { approvedById: actor.id, approvedAt: new Date() },
      });
      await this.notifications.notify(
        {
          userId: id,
          type: 'account_approved',
          title: 'Account approved',
          body: 'Your savings account is approved. Welcome!',
        },
        tx,
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'saver.approve',
          entityType: 'user',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'ACTIVE' },
        },
        tx,
      );
    });
    return this.detail(id);
  }

  /**
   * Rejects a self-registration. The account is deactivated, never deleted,
   * and the person is told why by SMS: they can't sign in to read an inbox.
   */
  async reject(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await this.moveFromPending(tx, id, 'DEACTIVATED');
      const user = await tx.user.findUnique({
        where: { id },
        select: { phone: true },
      });
      if (user?.phone) {
        await this.notifications.sendSms(
          {
            userId: id,
            phone: user.phone,
            body: `Your savings sign-up was not approved. Reason: ${reason}. Visit the office if you need help.`,
          },
          tx,
        );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'saver.reject',
          entityType: 'user',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'DEACTIVATED', reason },
        },
        tx,
      );
    });
    return this.detail(id);
  }

  /** Opens a savings account for the saver in another currency. */
  async openAccount(id: string, currencyCode: string, actor: AuthUser) {
    const saver = await this.prisma.user.findFirst({
      where: { id, role: 'SAVER' },
      select: { saverProfile: { select: { customerNumber: true } } },
    });
    if (!saver?.saverProfile) throw new NotFoundException('Saver not found');
    await this.checkCurrencies({ currencies: [currencyCode] });

    try {
      await this.prisma.$transaction(async (tx) => {
        const [account] = await this.openAccounts(tx, id, [currencyCode], {
          customerNumber: saver.saverProfile!.customerNumber,
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'account.open',
            entityType: 'account',
            entityId: account.id,
            after: { ownerId: id, currencyCode },
          },
          tx,
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          `This saver already has a ${currencyCode} account`,
        );
      }
      throw e;
    }
    return this.accounts.forOwner(id);
  }

  /** Links a new NFC savings card to the saver, replacing any old card. */
  async linkCard(id: string, nfcCardUid: string, actor: AuthUser) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const profile = await tx.saverProfile.findFirst({
          where: { userId: id, user: { role: 'SAVER' } },
          select: { nfcCardUid: true },
        });
        if (!profile) throw new NotFoundException('Saver not found');
        await tx.saverProfile.update({
          where: { userId: id },
          data: { nfcCardUid },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'saver.link_card',
            entityType: 'user',
            entityId: id,
            before: { nfcCardUid: profile.nfcCardUid },
            after: { nfcCardUid },
          },
          tx,
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          'This card is already linked to another saver',
        );
      }
      throw e;
    }
    return this.detail(id);
  }

  // ---------- helpers ----------

  /**
   * Checks the requested currencies exist and are active, and returns the
   * preferred one (the first, unless another listed one was chosen).
   */
  private async checkCurrencies(
    dto: Pick<SaverDetailsDto, 'currencies' | 'preferredCurrency'>,
  ) {
    const found = await this.prisma.currency.findMany({
      where: { code: { in: dto.currencies }, isActive: true },
      select: { code: true },
    });
    const active = new Set(found.map((c) => c.code));
    const missing = dto.currencies.filter((c) => !active.has(c));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Currency not supported: ${missing.join(', ')}`,
      );
    }
    const preferred = dto.preferredCurrency ?? dto.currencies[0];
    if (!dto.currencies.includes(preferred)) {
      throw new BadRequestException(
        'preferredCurrency must be one of the currencies chosen',
      );
    }
    return preferred;
  }

  /** Clear messages for the usual clashes, before the database's unique indexes catch them. */
  private async checkUnique(
    db: Db,
    dto: Pick<SaverDetailsDto, 'phone' | 'email' | 'nationalId'> & {
      username?: string;
      nfcCardUid?: string;
    },
  ) {
    const user = await db.user.findFirst({
      where: {
        OR: [
          { phone: dto.phone },
          ...(dto.username ? [{ username: dto.username }] : []),
          ...(dto.email ? [{ email: dto.email }] : []),
        ],
      },
      select: { phone: true, username: true, email: true },
    });
    if (user?.phone === dto.phone) {
      throw new ConflictException('This phone number is already registered');
    }
    if (dto.username && user?.username === dto.username) {
      throw new ConflictException('This username is taken');
    }
    if (dto.email && user?.email === dto.email) {
      throw new ConflictException('This email is already registered');
    }

    if (dto.nationalId || dto.nfcCardUid) {
      const profile = await db.saverProfile.findFirst({
        where: {
          OR: [
            ...(dto.nationalId ? [{ nationalId: dto.nationalId }] : []),
            ...(dto.nfcCardUid ? [{ nfcCardUid: dto.nfcCardUid }] : []),
          ],
        },
        select: { nationalId: true, nfcCardUid: true },
      });
      if (dto.nationalId && profile?.nationalId === dto.nationalId) {
        throw new ConflictException('This national ID is already registered');
      }
      if (dto.nfcCardUid && profile?.nfcCardUid === dto.nfcCardUid) {
        throw new ConflictException(
          'This card is already linked to another saver',
        );
      }
    }
  }

  /**
   * Runs `create` in a transaction with a fresh customer number and QR code.
   * If the numbers clash with an existing saver (very unlikely), tries again
   * with new ones. `create` checks the saver's own details first, so a clash
   * on phone or username is reported, not retried.
   */
  private async createWithNumbers<T>(
    create: (tx: Db, numbers: SaverNumbers) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const numbers = {
        customerNumber: newCustomerNumber(),
        qrCode: randomBytes(12).toString('base64url'),
      };
      try {
        return await this.prisma.$transaction((tx) => create(tx, numbers));
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        if (attempt >= MAX_NUMBER_ATTEMPTS) {
          throw new ConflictException(
            'This saver clashes with one registered at the same moment. Check the list and try again.',
          );
        }
      }
    }
  }

  private profileData(
    dto: SaverDetailsDto,
    numbers: SaverNumbers,
    preferredCurrencyCode: string,
  ) {
    return {
      customerNumber: numbers.customerNumber,
      qrCode: numbers.qrCode,
      nationalId: dto.nationalId,
      nextOfKinName: dto.nextOfKinName,
      nextOfKinPhone: dto.nextOfKinPhone,
      nextOfKinRelationship: dto.nextOfKinRelationship,
      preferredCurrencyCode,
    };
  }

  /** One account per currency. The account number is the currency plus the customer number's digits, e.g. UGX-482910375. */
  private async openAccounts(
    tx: Db,
    ownerId: string,
    currencies: string[],
    numbers: Pick<SaverNumbers, 'customerNumber'>,
  ) {
    const digits = numbers.customerNumber.slice(1);
    const accounts = [];
    for (const currencyCode of currencies) {
      accounts.push(
        await tx.account.create({
          data: {
            ownerId,
            currencyCode,
            accountNumber: `${currencyCode}-${digits}`,
          },
        }),
      );
    }
    return accounts;
  }

  /** What goes in the audit log: no password, nothing beyond what was registered. */
  private auditDetails(dto: SaverDetailsDto, customerNumber: string) {
    return {
      customerNumber,
      fullName: dto.fullName,
      phone: dto.phone,
      email: dto.email ?? null,
      currencies: dto.currencies,
    };
  }

  /** Moves a PENDING saver to `status`; anything else is a 404 or 409. */
  private async moveFromPending(
    tx: Db,
    id: string,
    status: 'ACTIVE' | 'DEACTIVATED',
  ) {
    const { count } = await tx.user.updateMany({
      where: { id, role: 'SAVER', status: 'PENDING' },
      data: { status },
    });
    if (count === 1) return;
    const user = await tx.user.findFirst({
      where: { id, role: 'SAVER' },
      select: { status: true },
    });
    if (!user) throw new NotFoundException('Saver not found');
    throw new ConflictException(
      `Only pending registrations can be reviewed; this saver is ${user.status}`,
    );
  }
}

interface SaverNumbers {
  customerNumber: string;
  qrCode: string;
}

/** C followed by 9 random digits, e.g. C482910375. */
export function newCustomerNumber(): string {
  return `C${randomInt(0, 1_000_000_000).toString().padStart(9, '0')}`;
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
