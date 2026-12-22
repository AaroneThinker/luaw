import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Money } from '../../common/money/money.js';
import { businessDay } from '../../common/time/business-day.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LedgerService } from '../transactions/ledger.service.js';
import type {
  ListCollectionsQueryDto,
  RecordCollectionDto,
  SetCollectionLimitDto,
} from './dto/collection.dto.js';

type Db = Prisma.TransactionClient;

/** A device clock this far ahead of the server is refused. */
const MAX_CLOCK_AHEAD_MS = 5 * 60_000;
/** Offline collections older than this are refused; they need a manual correction. */
const MAX_OFFLINE_DAYS = 30;
/** Tries when a generated receipt number is already taken. */
const MAX_RECEIPT_ATTEMPTS = 3;

/** Everything a receipt needs, loaded in one query. */
const RECEIPT_INCLUDE = {
  account: { include: { currency: true } },
  saver: {
    select: {
      id: true,
      fullName: true,
      saverProfile: { select: { customerNumber: true } },
    },
  },
  agent: { select: { id: true, fullName: true } },
  ledgerEntry: {
    include: {
      // The reversal that is waiting or done, if any (rejected ones don't count).
      reversals: {
        where: { status: { in: ['PENDING', 'APPROVED'] } },
        select: { id: true, status: true, receiptNumber: true },
        take: 1,
      },
    },
  },
} satisfies Prisma.CollectionInclude;

type CollectionWithReceipt = Prisma.CollectionGetPayload<{
  include: typeof RECEIPT_INCLUDE;
}>;

type LimitBreach = 'PER_TRANSACTION' | 'PER_DAY';

/**
 * Collections: cash an Admin picks up from a saver in the field.
 *
 * Recording one posts a COLLECTION credit to the ledger, keeps the device,
 * GPS and time, returns a receipt with the new balance and notifies the
 * saver, all in one transaction. A collection above the Admin's limits is
 * saved as PENDING and only counts once the Super Admin approves it.
 */
@Injectable()
export class CollectionsService {
  private readonly timeZone: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditLogsService,
    private readonly devices: DevicesService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.timeZone = config.get<string>('BUSINESS_TIMEZONE', 'Africa/Kampala');
  }

  /**
   * Records a cash collection and returns its receipt. Safe to send again
   * with the same idempotency key: the receipt already issued comes back
   * and nothing is saved twice.
   */
  async record(dto: RecordCollectionDto, actor: AuthUser) {
    if (actor.role === 'ADMIN' && !actor.deviceId) {
      throw new ForbiddenException(
        'Record collections from your registered phone or POS terminal',
      );
    }
    const repeat = await this.findRepeat(dto, actor);
    if (repeat) return repeat;

    const collectedAt = this.checkCollectedAt(dto.collectedAt);
    const amount = Money.of(dto.amount);

    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction((tx) =>
          this.recordIn(tx, dto, actor, amount, collectedAt),
        );
        return this.receipt(id);
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        // The same collection arriving twice at the same moment (a retry
        // racing the first send): the other request saved it.
        const raced = await this.findRepeat(dto, actor);
        if (raced) return raced;
        // Otherwise the generated receipt number was taken: try a new one.
        if (attempt >= MAX_RECEIPT_ATTEMPTS) throw e;
      }
    }
  }

  private async recordIn(
    tx: Db,
    dto: RecordCollectionDto,
    actor: AuthUser,
    amount: Prisma.Decimal,
    collectedAt: Date,
  ) {
    const account = await tx.account.findUnique({
      where: { id: dto.accountId },
      include: {
        currency: true,
        owner: { select: { id: true, role: true, status: true } },
      },
    });
    if (!account || account.owner.role !== 'SAVER') {
      throw new NotFoundException('Account not found');
    }
    if (account.owner.status !== 'ACTIVE') {
      throw new BadRequestException(
        `This saver is ${account.owner.status.toLowerCase()} and can't take collections`,
      );
    }
    if (account.status !== 'ACTIVE') {
      throw new BadRequestException(
        `This account is ${account.status.toLowerCase()}`,
      );
    }
    if (!Money.isValidAmount(amount, account.currency.decimalPlaces)) {
      throw new BadRequestException(
        account.currency.decimalPlaces === 0
          ? `${account.currencyCode} amounts must be whole numbers above 0`
          : `${account.currencyCode} amounts must be above 0 with at most ${account.currency.decimalPlaces} decimals`,
      );
    }
    if (actor.deviceId) {
      await this.devices.assertUsable(actor.deviceId, actor.id, tx);
    }

    const breach = await this.checkLimits(
      tx,
      actor,
      account.currencyCode,
      amount,
      collectedAt,
    );
    const status = breach ? 'PENDING' : 'APPROVED';

    const entry = await tx.ledgerEntry.create({
      data: {
        accountId: account.id,
        type: 'COLLECTION',
        direction: 'CREDIT',
        amount,
        status,
        receiptNumber: LedgerService.receiptNumber('RC', collectedAt),
        description: breach
          ? `Cash collection, waiting for approval (above the ${breach === 'PER_DAY' ? 'daily' : 'single collection'} limit)`
          : 'Cash collection',
        createdById: actor.id,
        occurredAt: collectedAt,
      },
    });
    // PENDING entries don't count, so this is the balance the saver can rely on now.
    const balance = await this.ledger.balance(account.id, tx);

    const collection = await tx.collection.create({
      data: {
        idempotencyKey: dto.idempotencyKey,
        saverId: account.ownerId,
        agentId: actor.id,
        accountId: account.id,
        currencyCode: account.currencyCode,
        amount,
        balanceAfter: balance,
        ledgerEntryId: entry.id,
        deviceId: actor.deviceId,
        latitude: dto.latitude,
        longitude: dto.longitude,
        collectedAt,
      },
    });

    const dp = account.currency.decimalPlaces;
    const cur = account.currencyCode;
    await this.notifications.notify(
      status === 'APPROVED'
        ? {
            userId: account.ownerId,
            type: 'collection_recorded',
            title: 'Savings received',
            body: `${cur} ${Money.format(amount, dp)} received. New balance: ${cur} ${Money.format(balance, dp)}. Receipt no. ${entry.receiptNumber}`,
            data: { collectionId: collection.id, accountId: account.id },
            sms: true,
          }
        : {
            userId: account.ownerId,
            type: 'collection_pending',
            title: 'Savings recorded, awaiting approval',
            body: `${cur} ${Money.format(amount, dp)} recorded. It will be added to your balance once approved. Receipt no. ${entry.receiptNumber}`,
            data: { collectionId: collection.id, accountId: account.id },
            sms: true,
          },
      tx,
    );

    await this.audit.record(
      {
        actorId: actor.id,
        action: 'collection.record',
        entityType: 'collection',
        entityId: collection.id,
        after: {
          accountId: account.id,
          amount: amount.toString(),
          currency: cur,
          status,
          receiptNumber: entry.receiptNumber,
          ...(breach ? { limitExceeded: breach } : {}),
        },
        deviceId: actor.deviceId,
        latitude: dto.latitude?.toString(),
        longitude: dto.longitude?.toString(),
      },
      tx,
    );

    return collection.id;
  }

  /** Collections, newest first. Admins only ever see their own. */
  async list(query: ListCollectionsQueryDto, actor: AuthUser) {
    const where: Prisma.CollectionWhereInput = {
      agentId: actor.role === 'SUPER_ADMIN' ? query.agentId : actor.id,
      saverId: query.saverId,
      collectedAt:
        query.from || query.to
          ? {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lt: new Date(query.to) } : {}),
            }
          : undefined,
      currencyCode: query.currency,
      ...(query.status
        ? { ledgerEntry: { is: { status: query.status } } }
        : {}),
    };

    const rows = await this.prisma.collection.findMany({
      where,
      orderBy: [{ collectedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: RECEIPT_INCLUDE,
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((c) => this.toReceipt(c)),
    };
  }

  /** One collection's receipt, e.g. to reprint it. Admins can only open their own. */
  async receipt(id: string, actor?: AuthUser) {
    const collection = await this.prisma.collection.findFirst({
      where: {
        id,
        ...(actor && actor.role !== 'SUPER_ADMIN' ? { agentId: actor.id } : {}),
      },
      include: RECEIPT_INCLUDE,
    });
    if (!collection) throw new NotFoundException('Collection not found');
    return this.toReceipt(collection);
  }

  /** Super Admin approves a collection that was above the limits. It now counts in the balance. */
  async approve(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const collection = await this.reviewPending(tx, id, actor, 'APPROVED');
      const { account } = collection;
      const balance = await this.ledger.balance(account.id, tx);
      const dp = account.currency.decimalPlaces;
      const cur = account.currencyCode;
      await this.notifications.notify(
        {
          userId: collection.saverId,
          type: 'collection_recorded',
          title: 'Savings received',
          body: `${cur} ${Money.format(collection.amount, dp)} approved. New balance: ${cur} ${Money.format(balance, dp)}. Receipt no. ${collection.ledgerEntry!.receiptNumber}`,
          data: { collectionId: id, accountId: account.id },
          sms: true,
        },
        tx,
      );
    });
    return this.receipt(id);
  }

  /** Super Admin rejects a collection that was above the limits. It never counts. */
  async reject(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const collection = await this.reviewPending(
        tx,
        id,
        actor,
        'REJECTED',
        reason,
      );
      const { account } = collection;
      await this.notifications.notify(
        {
          userId: collection.saverId,
          type: 'collection_rejected',
          title: 'Collection not approved',
          body: `${account.currencyCode} ${Money.format(collection.amount, account.currency.decimalPlaces)} (receipt no. ${collection.ledgerEntry!.receiptNumber}) was not approved and is not in your balance. Reason: ${reason}`,
          data: { collectionId: id, accountId: account.id },
          sms: true,
        },
        tx,
      );
    });
    return this.receipt(id);
  }

  /** Limits per currency: the defaults, and per-Admin overrides. Admins see only theirs. */
  async listLimits(actor: AuthUser) {
    const rows = await this.prisma.collectionLimit.findMany({
      where:
        actor.role === 'SUPER_ADMIN'
          ? undefined
          : { OR: [{ agentId: null }, { agentId: actor.id }] },
      include: { currency: true },
      orderBy: [{ currencyCode: 'asc' }, { agentId: 'asc' }],
    });
    return rows.map((l) => {
      const dp = l.currency.decimalPlaces;
      return {
        id: l.id,
        currency: l.currencyCode,
        agentId: l.agentId,
        perTxnMax: Money.toApi(l.perTxnMax, dp),
        perTxnMaxFormatted: Money.format(l.perTxnMax, dp),
        perDayMax: Money.toApi(l.perDayMax, dp),
        perDayMaxFormatted: Money.format(l.perDayMax, dp),
        updatedAt: l.updatedAt,
      };
    });
  }

  /** Super Admin sets the limits for a currency, for one Admin or as the default. */
  async setLimit(dto: SetCollectionLimitDto, actor: AuthUser) {
    const perTxnMax = Money.of(dto.perTxnMax);
    const perDayMax = Money.of(dto.perDayMax);
    if (perTxnMax.greaterThan(perDayMax)) {
      throw new BadRequestException('perTxnMax cannot be more than perDayMax');
    }
    const currency = await this.prisma.currency.findUnique({
      where: { code: dto.currencyCode },
    });
    if (!currency) throw new BadRequestException('Unknown currency');
    if (
      !Money.isValidAmount(perTxnMax, currency.decimalPlaces) ||
      !Money.isValidAmount(perDayMax, currency.decimalPlaces)
    ) {
      throw new BadRequestException(
        `Limits must be above 0 with at most ${currency.decimalPlaces} decimals for ${currency.code}`,
      );
    }
    if (dto.agentId) {
      const agent = await this.prisma.user.findFirst({
        where: { id: dto.agentId, role: 'ADMIN' },
        select: { id: true },
      });
      if (!agent) throw new BadRequestException('agentId must be an Admin');
    }

    // MySQL lets a unique index hold several NULLs, so the default
    // (agentId NULL) can't use upsert: look it up and update or create.
    await this.prisma.$transaction(async (tx) => {
      const agentId = dto.agentId ?? null;
      const before = await tx.collectionLimit.findFirst({
        where: { currencyCode: dto.currencyCode, agentId },
      });
      const after = before
        ? await tx.collectionLimit.update({
            where: { id: before.id },
            data: { perTxnMax, perDayMax },
          })
        : await tx.collectionLimit.create({
            data: {
              currencyCode: dto.currencyCode,
              agentId,
              perTxnMax,
              perDayMax,
            },
          });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'collection_limit.set',
          entityType: 'collection_limit',
          entityId: after.id,
          before: before
            ? {
                perTxnMax: before.perTxnMax.toString(),
                perDayMax: before.perDayMax.toString(),
              }
            : undefined,
          after: {
            currencyCode: dto.currencyCode,
            agentId,
            perTxnMax: perTxnMax.toString(),
            perDayMax: perDayMax.toString(),
          },
        },
        tx,
      );
    });
    return this.listLimits(actor);
  }

  // ---------- helpers ----------

  /**
   * The receipt already issued for this idempotency key, if any. The same
   * key with different details, or from another Admin, is refused.
   */
  private async findRepeat(dto: RecordCollectionDto, actor: AuthUser) {
    const existing = await this.prisma.collection.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: RECEIPT_INCLUDE,
    });
    if (!existing) return null;
    const same =
      existing.agentId === actor.id &&
      existing.accountId === dto.accountId &&
      existing.amount.equals(Money.of(dto.amount));
    if (!same) {
      throw new ConflictException(
        'This idempotency key was already used for a different collection',
      );
    }
    return this.toReceipt(existing);
  }

  private checkCollectedAt(value: string) {
    const collectedAt = new Date(value);
    const now = Date.now();
    if (collectedAt.getTime() > now + MAX_CLOCK_AHEAD_MS) {
      throw new BadRequestException(
        "collectedAt is in the future: check the device's date and time",
      );
    }
    if (collectedAt.getTime() < now - MAX_OFFLINE_DAYS * 86_400_000) {
      throw new BadRequestException(
        `collectedAt is more than ${MAX_OFFLINE_DAYS} days ago; ask the Super Admin to record it`,
      );
    }
    return collectedAt;
  }

  /**
   * Which limit this collection breaks, if any. Only Admins have limits;
   * a Super Admin's collections need no approval.
   *
   * Locks the Admin's user row first, so two collections synced at the same
   * moment can't both slip under the daily limit.
   */
  private async checkLimits(
    tx: Db,
    actor: AuthUser,
    currencyCode: string,
    amount: Prisma.Decimal,
    collectedAt: Date,
  ): Promise<LimitBreach | null> {
    if (actor.role !== 'ADMIN') return null;

    const limits = await tx.collectionLimit.findMany({
      where: { currencyCode, OR: [{ agentId: actor.id }, { agentId: null }] },
    });
    const limit =
      limits.find((l) => l.agentId === actor.id) ??
      limits.find((l) => l.agentId === null);
    if (!limit) return null;

    if (amount.greaterThan(limit.perTxnMax)) return 'PER_TRANSACTION';

    await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR UPDATE`;
    const day = businessDay(collectedAt, this.timeZone);
    const sofar = await tx.collection.aggregate({
      _sum: { amount: true },
      where: {
        agentId: actor.id,
        currencyCode,
        collectedAt: { gte: day.start, lt: day.end },
        ledgerEntry: { is: { status: { not: 'REJECTED' } } },
      },
    });
    const total = (sofar._sum.amount ?? Money.zero()).plus(amount);
    return total.greaterThan(limit.perDayMax) ? 'PER_DAY' : null;
  }

  /** Moves a PENDING collection's ledger entry to APPROVED or REJECTED. */
  private async reviewPending(
    tx: Db,
    id: string,
    actor: AuthUser,
    status: 'APPROVED' | 'REJECTED',
    reason?: string,
  ) {
    const collection = await tx.collection.findUnique({
      where: { id },
      include: RECEIPT_INCLUDE,
    });
    if (!collection?.ledgerEntry) {
      throw new NotFoundException('Collection not found');
    }
    const { count } = await tx.ledgerEntry.updateMany({
      where: { id: collection.ledgerEntry.id, status: 'PENDING' },
      data: {
        status,
        reason,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      },
    });
    if (count === 0) {
      throw new ConflictException(
        `Only collections waiting for approval can be reviewed; this one is ${collection.ledgerEntry.status}`,
      );
    }
    await this.audit.record(
      {
        actorId: actor.id,
        action:
          status === 'APPROVED' ? 'collection.approve' : 'collection.reject',
        entityType: 'collection',
        entityId: id,
        before: { status: 'PENDING' },
        after: reason ? { status, reason } : { status },
      },
      tx,
    );
    return collection;
  }

  /** The receipt: what the app shows, shares and prints. Amounts come plain and with commas. */
  private toReceipt(c: CollectionWithReceipt) {
    const dp = c.account.currency.decimalPlaces;
    const entry = c.ledgerEntry;
    return {
      id: c.id,
      receiptNumber: entry?.receiptNumber ?? null,
      status: entry?.status ?? null,
      note: entry?.status === 'PENDING' ? entry.description : null,
      rejectionReason: entry?.status === 'REJECTED' ? entry.reason : null,
      reversal: entry?.reversals[0] ?? null,
      currency: c.account.currencyCode,
      amount: Money.toApi(c.amount, dp),
      amountFormatted: Money.format(c.amount, dp),
      balanceAfter: Money.toApi(c.balanceAfter, dp),
      balanceAfterFormatted: Money.format(c.balanceAfter, dp),
      saver: {
        id: c.saver.id,
        fullName: c.saver.fullName,
        customerNumber: c.saver.saverProfile?.customerNumber ?? null,
      },
      accountNumber: c.account.accountNumber,
      agent: { id: c.agent.id, fullName: c.agent.fullName },
      collectedAt: c.collectedAt,
      syncedAt: c.syncedAt,
      deviceId: c.deviceId,
      latitude: c.latitude?.toString() ?? null,
      longitude: c.longitude?.toString() ?? null,
    };
  }
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
