import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Money } from '../../common/money/money.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LedgerService } from '../transactions/ledger.service.js';
import type {
  ListReversalsQueryDto,
  RequestReversalDto,
} from './dto/reversal.dto.js';

type Db = Prisma.TransactionClient;

/** Tries when a generated receipt number happens to be taken already. */
const MAX_RECEIPT_ATTEMPTS = 3;

const INCLUDE = {
  account: {
    select: {
      id: true,
      ownerId: true,
      currencyCode: true,
      currency: { select: { decimalPlaces: true } },
      owner: {
        select: {
          id: true,
          fullName: true,
          saverProfile: { select: { customerNumber: true } },
        },
      },
    },
  },
  reverses: {
    select: {
      id: true,
      type: true,
      direction: true,
      amount: true,
      receiptNumber: true,
      occurredAt: true,
      collection: { select: { id: true, agentId: true } },
      withdrawalRequest: { select: { id: true, paidOutById: true } },
    },
  },
} satisfies Prisma.LedgerEntryInclude;
type Reversal = Prisma.LedgerEntryGetPayload<{ include: typeof INCLUDE }>;

/**
 * Corrections. Nothing in the ledger is ever changed or deleted: a mistake
 * is cancelled by a REVERSAL entry for the same amount in the other
 * direction, pointing at the entry it cancels.
 *
 * - Collections and withdrawal payouts can be reversed, once approved.
 * - An Admin asks to reverse their own collections and payouts; the request
 *   waits for the Super Admin. A Super Admin's reversal applies at once.
 * - Reversing a collection never takes a balance below zero. While it
 *   waits, its amount is held back from what the saver can withdraw.
 * - The reversal changes the balance, and the Admin's cash in hand, when it
 *   takes effect (approval), not on the day of the original entry.
 */
@Injectable()
export class ReversalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditLogsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Ask to reverse a collection or payout, found by its receipt number. */
  async request(dto: RequestReversalDto, actor: AuthUser, ipAddress?: string) {
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction((tx) =>
          this.requestIn(tx, dto, actor, ipAddress),
        );
        return this.get(id, actor);
      } catch (e) {
        // The generated receipt number was taken: try a new one.
        if (!isUniqueViolation(e) || attempt >= MAX_RECEIPT_ATTEMPTS) throw e;
      }
    }
  }

  /** Super Admin: apply an Admin's request. */
  async approve(id: string, actor: AuthUser, ipAddress?: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ledger_entries WHERE id = ${id} FOR UPDATE`;
      const r = await this.loadPending(tx, id);
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${r.accountId} FOR UPDATE`;
      if (r.direction === 'DEBIT') {
        // This request is itself held back, so what is left must not go below zero.
        await this.assertCanTakeBack(tx, r, Money.zero());
      }
      const now = new Date();
      await tx.ledgerEntry.update({
        where: { id },
        data: {
          status: 'APPROVED',
          reviewedById: actor.id,
          reviewedAt: now,
          // The balance changes now.
          occurredAt: now,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'reversal.approve',
          entityType: 'ledger_entry',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'APPROVED' },
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
      await this.tellSaver(tx, r);
      await this.notifications.notify(
        {
          userId: r.createdById,
          type: 'reversal_approved',
          title: 'Reversal approved',
          body: `Your reversal of receipt no. ${r.reverses!.receiptNumber} was approved.`,
          data: { reversalId: id },
        },
        tx,
      );
    });
    return this.get(id, actor);
  }

  /** Super Admin: turn down an Admin's request. The original entry stands. */
  async reject(
    id: string,
    reason: string,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ledger_entries WHERE id = ${id} FOR UPDATE`;
      const r = await this.loadPending(tx, id);
      await tx.ledgerEntry.update({
        where: { id },
        data: {
          status: 'REJECTED',
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: reason,
        },
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'reversal.reject',
          entityType: 'ledger_entry',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'REJECTED', reason },
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
      await this.notifications.notify(
        {
          userId: r.createdById,
          type: 'reversal_rejected',
          title: 'Reversal not approved',
          body: `Your reversal of receipt no. ${r.reverses!.receiptNumber} was not approved. Reason: ${reason}`,
          data: { reversalId: id },
        },
        tx,
      );
    });
    return this.get(id, actor);
  }

  /**
   * Reversals, newest first. Admins see those they asked for and those of
   * their own collections and payouts.
   */
  async list(query: ListReversalsQueryDto, actor: AuthUser) {
    const rows = await this.prisma.ledgerEntry.findMany({
      where: { ...this.visibleTo(actor), status: query.status },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: INCLUDE,
    });
    const page = toPage(rows, query.limit);
    return {
      items: await this.toViews(page.items),
      nextCursor: page.nextCursor,
    };
  }

  async get(id: string, actor: AuthUser) {
    const r = await this.prisma.ledgerEntry.findFirst({
      where: { id, ...this.visibleTo(actor) },
      include: INCLUDE,
    });
    if (!r) throw new NotFoundException('Reversal not found');
    return (await this.toViews([r]))[0];
  }

  // ---------- helpers ----------

  private async requestIn(
    tx: Db,
    dto: RequestReversalDto,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    const found = await tx.ledgerEntry.findUnique({
      where: { receiptNumber: dto.receiptNumber },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('No entry with this receipt number');
    }
    // One reversal at a time per entry, then the account's balance.
    await tx.$queryRaw`SELECT id FROM ledger_entries WHERE id = ${found.id} FOR UPDATE`;
    const original = await tx.ledgerEntry.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        account: { include: { currency: true } },
        collection: { select: { agentId: true } },
        withdrawalRequest: { select: { paidOutById: true } },
      },
    });
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${original.accountId} FOR UPDATE`;

    if (original.type === 'REVERSAL') {
      throw new BadRequestException("A reversal can't be reversed");
    }
    if (original.status !== 'APPROVED') {
      throw new BadRequestException(
        original.status === 'PENDING'
          ? 'This collection is still waiting for approval: reject it instead'
          : 'This entry was rejected and never counted',
      );
    }
    const madeBy =
      original.collection?.agentId ?? original.withdrawalRequest?.paidOutById;
    if (actor.role !== 'SUPER_ADMIN' && madeBy !== actor.id) {
      throw new ForbiddenException(
        'You can only ask to reverse collections and payouts you made',
      );
    }
    const open = await tx.ledgerEntry.findFirst({
      where: {
        reversesId: original.id,
        status: { in: ['PENDING', 'APPROVED'] },
      },
      select: { status: true, receiptNumber: true },
    });
    if (open) {
      throw new ConflictException(
        open.status === 'PENDING'
          ? `A reversal of this entry is already waiting for approval (${open.receiptNumber})`
          : `This entry is already reversed (${open.receiptNumber})`,
      );
    }

    const direction = original.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT';
    if (direction === 'DEBIT') {
      await this.assertCanTakeBack(
        tx,
        {
          accountId: original.accountId,
          amount: original.amount,
          account: original.account,
        },
        original.amount,
      );
    }

    const direct = actor.role === 'SUPER_ADMIN';
    const now = new Date();
    const entry = await tx.ledgerEntry.create({
      data: {
        accountId: original.accountId,
        type: 'REVERSAL',
        direction,
        amount: original.amount,
        status: direct ? 'APPROVED' : 'PENDING',
        receiptNumber: LedgerService.receiptNumber('RV', now),
        description: `Reversal of ${original.receiptNumber}`,
        reversesId: original.id,
        createdById: actor.id,
        reason: dto.reason,
        ...(direct ? { reviewedById: actor.id, reviewedAt: now } : {}),
        occurredAt: now,
      },
      include: INCLUDE,
    });
    await this.audit.record(
      {
        actorId: actor.id,
        action: direct ? 'reversal.apply' : 'reversal.request',
        entityType: 'ledger_entry',
        entityId: entry.id,
        after: {
          reverses: original.receiptNumber,
          receiptNumber: entry.receiptNumber,
          direction,
          amount: original.amount.toString(),
          reason: dto.reason,
          status: entry.status,
        },
        ipAddress,
        deviceId: actor.deviceId,
      },
      tx,
    );
    if (direct) await this.tellSaver(tx, entry);
    return entry.id;
  }

  /**
   * Taking the amount back must leave enough for the balance not to go
   * below zero, after open withdrawal requests and other pending reversals.
   * `extra` is the amount not yet held back (a new request).
   */
  private async assertCanTakeBack(
    tx: Db,
    r: {
      accountId: string;
      amount: Prisma.Decimal;
      account: { currencyCode: string; currency: { decimalPlaces: number } };
    },
    extra: Prisma.Decimal,
  ) {
    const available =
      (await this.ledger.available([r.accountId], tx)).get(r.accountId) ??
      Money.zero();
    if (available.minus(extra).isNegative()) {
      const cur = r.account.currencyCode;
      const dp = r.account.currency.decimalPlaces;
      const free = available.minus(extra).plus(r.amount);
      const spare = free.isNegative() ? Money.zero() : free;
      throw new BadRequestException(
        `The saver's balance is too low to take back ${cur} ${Money.format(r.amount, dp)}: only ${cur} ${Money.format(spare, dp)} is free. Reverse or reject their withdrawal first.`,
      );
    }
  }

  private async loadPending(tx: Db, id: string) {
    const r = await tx.ledgerEntry.findFirst({
      where: { id, type: 'REVERSAL' },
      include: INCLUDE,
    });
    if (!r) throw new NotFoundException('Reversal not found');
    if (r.status !== 'PENDING') {
      throw new ConflictException(
        `This reversal is already ${r.status.toLowerCase()}`,
      );
    }
    return r;
  }

  /** Tells the saver by push and SMS: their money changed. */
  private async tellSaver(tx: Db, r: Reversal) {
    const { account } = r;
    const cur = account.currencyCode;
    const dp = account.currency.decimalPlaces;
    const balance = await this.ledger.balance(account.id, tx);
    const amount = `${cur} ${Money.format(r.amount, dp)}`;
    const original = r.reverses!.receiptNumber;
    const body =
      r.direction === 'DEBIT'
        ? `${amount} (receipt no. ${original}) was taken off your balance as a correction. Reason: ${r.reason}.`
        : `${amount} withdrawal (receipt no. ${original}) was reversed and is back in your balance. Reason: ${r.reason}.`;
    await this.notifications.notify(
      {
        userId: account.ownerId,
        type: 'reversal_applied',
        title:
          r.direction === 'DEBIT'
            ? 'Collection reversed'
            : 'Withdrawal reversed',
        body: `${body} New balance: ${cur} ${Money.format(balance, dp)}. Ref. ${r.receiptNumber}`,
        data: { reversalId: r.id, accountId: account.id },
        sms: true,
      },
      tx,
    );
  }

  private visibleTo(actor: AuthUser): Prisma.LedgerEntryWhereInput {
    if (actor.role === 'SUPER_ADMIN') return { type: 'REVERSAL' };
    return {
      type: 'REVERSAL',
      OR: [
        { createdById: actor.id },
        { reverses: { collection: { agentId: actor.id } } },
        { reverses: { withdrawalRequest: { paidOutById: actor.id } } },
      ],
    };
  }

  private async toViews(rows: Reversal[]) {
    const peopleIds = new Set<string>();
    for (const r of rows) {
      peopleIds.add(r.createdById);
      if (r.reviewedById) peopleIds.add(r.reviewedById);
    }
    const people = await this.prisma.user.findMany({
      where: { id: { in: [...peopleIds] } },
      select: { id: true, fullName: true },
    });
    const name = (id: string | null) =>
      id
        ? { id, fullName: people.find((p) => p.id === id)?.fullName ?? null }
        : null;

    return rows.map((r) => {
      const dp = r.account.currency.decimalPlaces;
      const o = r.reverses;
      return {
        id: r.id,
        receiptNumber: r.receiptNumber,
        status: r.status,
        direction: r.direction,
        currency: r.account.currencyCode,
        amount: Money.toApi(r.amount, dp),
        amountFormatted: Money.format(r.amount, dp),
        reason: r.reason,
        requestedBy: name(r.createdById),
        requestedAt: r.createdAt,
        reviewedBy: name(r.reviewedById),
        reviewedAt: r.reviewedAt,
        reviewNote: r.reviewNote,
        /** When it changed the balance; null until approved. */
        effectiveAt: r.status === 'APPROVED' ? r.occurredAt : null,
        saver: {
          id: r.account.owner.id,
          fullName: r.account.owner.fullName,
          customerNumber: r.account.owner.saverProfile?.customerNumber ?? null,
        },
        accountId: r.account.id,
        reverses: o
          ? {
              id: o.id,
              type: o.type,
              receiptNumber: o.receiptNumber,
              amount: Money.toApi(o.amount, dp),
              amountFormatted: Money.format(o.amount, dp),
              occurredAt: o.occurredAt,
              collectionId: o.collection?.id ?? null,
              withdrawalId: o.withdrawalRequest?.id ?? null,
            }
          : null,
      };
    });
  }
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
