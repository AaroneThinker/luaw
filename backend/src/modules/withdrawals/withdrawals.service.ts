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
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { CashInHandService } from '../cash-handovers/cash-in-hand.service.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { LedgerService } from '../transactions/ledger.service.js';
import type {
  ListWithdrawalsQueryDto,
  MyWithdrawalsQueryDto,
  PayOutDto,
  RequestWithdrawalDto,
} from './dto/withdrawal.dto.js';

type Db = Prisma.TransactionClient;

/** Tries when a generated receipt number is already taken. */
const MAX_RECEIPT_ATTEMPTS = 3;
/** Requests not yet paid out; their amount is held back. */
const OPEN = ['PENDING', 'APPROVED'] as const;

const WITHDRAWAL_INCLUDE = {
  account: { include: { currency: true } },
  requestedBy: { select: { id: true, fullName: true } },
  saver: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      saverProfile: { select: { customerNumber: true } },
    },
  },
  reviewedBy: { select: { id: true, fullName: true } },
  paidOutBy: { select: { id: true, fullName: true } },
  ledgerEntry: {
    select: {
      receiptNumber: true,
      // The reversal that is waiting or done, if any (rejected ones don't count).
      reversals: {
        where: { status: { in: ['PENDING', 'APPROVED'] } },
        select: { id: true, status: true, receiptNumber: true },
        take: 1,
      },
    },
  },
} satisfies Prisma.WithdrawalRequestInclude;

type WithdrawalWithLinks = Prisma.WithdrawalRequestGetPayload<{
  include: typeof WITHDRAWAL_INCLUDE;
}>;

/**
 * Withdrawals. A saver asks from the app; an Admin or the Super Admin
 * approves it and records the payout, which posts the WITHDRAWAL debit to
 * the ledger and tells the saver their new balance.
 *
 * - A request can't be for more than the saver can still ask for: the
 *   balance minus requests not yet paid out.
 * - The payout can't be for more than the balance at that moment.
 * - Payouts are cash, handed to the saver at the office, against a code
 *   sent to the saver's phone. Only the Super Admin can pay without it, and
 *   must say why.
 * - Cash an Admin pays out comes out of their cash in hand, so they must
 *   hold enough. A Super Admin's cash payouts are from the office.
 * - Staff can ask on behalf of a saver without the app. The saver is told
 *   by SMS straight away, and someone else must approve or pay it out.
 */
@Injectable()
export class WithdrawalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly cash: CashInHandService,
    private readonly audit: AuditLogsService,
    private readonly devices: DevicesService,
    private readonly notifications: NotificationsService,
    private readonly otp: OtpService,
    config: ConfigService,
  ) {
    this.organisation = config.get<string>('ORGANISATION_NAME', 'LUAW Savings');
  }

  private readonly organisation: string;

  // ---------- saver ----------

  async request(dto: RequestWithdrawalDto, saver: AuthUser) {
    const id = await this.prisma.$transaction((tx) =>
      this.createIn(tx, dto, saver, saver.id),
    );
    return this.getMine(id, saver);
  }

  async listMine(query: MyWithdrawalsQueryDto, saver: AuthUser) {
    return this.page({ saverId: saver.id, status: query.status }, query, true);
  }

  async getMine(id: string, saver: AuthUser) {
    const w = await this.prisma.withdrawalRequest.findFirst({
      where: { id, saverId: saver.id },
      include: WITHDRAWAL_INCLUDE,
    });
    if (!w) throw new NotFoundException('Withdrawal not found');
    return toView(w, true);
  }

  /** The saver calls off a request that hasn't been paid out. */
  async cancel(id: string, saver: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawalRequest.findFirst({
        where: { id, saverId: saver.id },
        select: { status: true },
      });
      if (!w) throw new NotFoundException('Withdrawal not found');
      const { count } = await tx.withdrawalRequest.updateMany({
        where: { id, status: { in: [...OPEN] } },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (count === 0) {
        throw new ConflictException(
          `This withdrawal is ${w.status.toLowerCase()} and can't be cancelled`,
        );
      }
      await this.audit.record(
        {
          actorId: saver.id,
          action: 'withdrawal.cancel',
          entityType: 'withdrawal_request',
          entityId: id,
          before: { status: w.status },
          after: { status: 'CANCELLED' },
        },
        tx,
      );
    });
    return this.getMine(id, saver);
  }

  // ---------- staff ----------

  /**
   * Ask on behalf of a saver without the app. The saver gets an SMS at once,
   * and someone else must approve or pay it out.
   */
  async requestForSaver(dto: RequestWithdrawalDto, actor: AuthUser) {
    const id = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.findUnique({
        where: { id: dto.accountId },
        select: { owner: { select: { id: true, role: true, status: true } } },
      });
      if (!account || account.owner.role !== 'SAVER') {
        throw new NotFoundException('Account not found');
      }
      if (account.owner.status !== 'ACTIVE') {
        throw new BadRequestException(
          `This saver is ${account.owner.status.toLowerCase()}`,
        );
      }
      return this.createIn(tx, dto, actor, account.owner.id);
    });
    return this.get(id);
  }

  /** Requests, newest first. Every Admin can handle every saver's. */
  async list(query: ListWithdrawalsQueryDto) {
    return this.page(
      {
        status: query.status,
        saverId: query.saverId,
        paidOutById: query.paidOutById,
        currencyCode: query.currency,
        createdAt:
          query.from || query.to
            ? {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lt: new Date(query.to) } : {}),
              }
            : undefined,
      },
      query,
      false,
    );
  }

  async get(id: string) {
    const w = await this.prisma.withdrawalRequest.findUnique({
      where: { id },
      include: WITHDRAWAL_INCLUDE,
    });
    if (!w) throw new NotFoundException('Withdrawal not found');
    return toView(w, false);
  }

  /** Agree to a request; it still has to be paid out. */
  async approve(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const w = await this.load(tx, id);
      assertNotRequester(w, actor, 'approve');
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${w.accountId} FOR UPDATE`;
      // Other approved requests come first; pending ones don't block this.
      const [balance, approved] = await Promise.all([
        this.ledger.balance(w.accountId, tx),
        tx.withdrawalRequest.aggregate({
          where: {
            accountId: w.accountId,
            status: 'APPROVED',
            id: { not: id },
          },
          _sum: { amount: true },
        }),
      ]);
      const free = balance.minus(approved._sum.amount ?? Money.zero());
      const dp = w.account.currency.decimalPlaces;
      if (w.amount.greaterThan(free)) {
        throw new BadRequestException(
          `The account has ${w.currencyCode} ${Money.format(free, dp)} free for withdrawal; this request is for ${w.currencyCode} ${Money.format(w.amount, dp)}`,
        );
      }
      await this.move(tx, w, ['PENDING'], {
        status: 'APPROVED',
        reviewedById: actor.id,
        reviewedAt: new Date(),
      });
      await this.notifications.notify(
        {
          userId: w.saverId,
          type: 'withdrawal_approved',
          title: 'Withdrawal approved',
          body: `Your withdrawal of ${w.currencyCode} ${Money.format(w.amount, dp)} was approved and will be paid out soon.`,
          data: { withdrawalId: id, accountId: w.accountId },
        },
        tx,
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'withdrawal.approve',
          entityType: 'withdrawal_request',
          entityId: id,
          before: { status: w.status },
          after: { status: 'APPROVED' },
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async reject(id: string, reason: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const w = await this.load(tx, id);
      await this.move(tx, w, [...OPEN], {
        status: 'REJECTED',
        rejectionReason: reason,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      });
      await this.notifications.notify(
        {
          userId: w.saverId,
          type: 'withdrawal_rejected',
          title: 'Withdrawal not approved',
          body: `Your withdrawal of ${w.currencyCode} ${Money.format(w.amount, w.account.currency.decimalPlaces)} was not approved. Reason: ${reason}`,
          data: { withdrawalId: id, accountId: w.accountId },
        },
        tx,
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'withdrawal.reject',
          entityType: 'withdrawal_request',
          entityId: id,
          before: { status: w.status },
          after: { status: 'REJECTED', reason },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Sends the saver a code to give at the office when they collect the
   * cash. A new code replaces the last one; one a minute, five an hour.
   */
  async sendPayoutCode(id: string, actor: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      if (actor.deviceId) {
        await this.devices.assertUsable(actor.deviceId, actor.id, tx);
      }
      const w = await this.load(tx, id);
      assertNotRequester(w, actor, 'pay out');
      if (!(OPEN as readonly string[]).includes(w.status)) {
        throw new ConflictException(
          `This withdrawal is ${w.status.toLowerCase()}; it can't be paid out`,
        );
      }
      const saver = await tx.user.findUniqueOrThrow({
        where: { id: w.saverId },
        select: { id: true, phone: true },
      });
      const amount = `${w.currencyCode} ${Money.format(w.amount, w.account.currency.decimalPlaces)}`;
      const sent = await this.otp.issue(saver, 'WITHDRAWAL_PAYOUT', tx, {
        subjectId: w.id,
        message: (code) =>
          `Your code to collect ${amount} is ${code}. Give it to staff at the office only when they hand you the cash. It works for 10 minutes.`,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'withdrawal.payout_code',
          entityType: 'withdrawal_request',
          entityId: id,
          after: { sentTo: sent.sentTo },
          deviceId: actor.deviceId,
        },
        tx,
      );
      return sent;
    });
  }

  /**
   * Records that the cash was handed to the saver, against the code from
   * their phone. Posts the WITHDRAWAL debit and tells the saver their new
   * balance. A PENDING request is approved and paid in one step.
   */
  async payOut(id: string, dto: PayOutDto, actor: AuthUser) {
    const fromCashInHand = actor.role === 'ADMIN';
    if (fromCashInHand && !actor.deviceId) {
      throw new ForbiddenException(
        'Pay out cash from your registered phone or POS terminal',
      );
    }
    if (dto.skipCodeReason) {
      if (actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException(
          "Only the Super Admin can pay out without the saver's code",
        );
      }
      if (dto.code) {
        throw new BadRequestException(
          'Give the code or a reason to go without it, not both',
        );
      }
    } else if (!dto.code) {
      throw new BadRequestException(
        actor.role === 'SUPER_ADMIN'
          ? "Enter the code sent to the saver's phone (code), or why you are paying without it (skipCodeReason)"
          : "Enter the code sent to the saver's phone (code)",
      );
    }
    // Checked before the payout, so a wrong code always counts as a try.
    const otpId = dto.code
      ? await this.checkPayoutCode(id, dto.code, actor)
      : undefined;

    for (let attempt = 1; ; attempt++) {
      try {
        await this.prisma.$transaction((tx) =>
          this.payOutIn(tx, id, dto, actor, fromCashInHand, otpId),
        );
        return this.get(id);
      } catch (e) {
        // The generated receipt number was taken: try a new one.
        if (!isUniqueViolation(e) || attempt >= MAX_RECEIPT_ATTEMPTS) throw e;
      }
    }
  }

  /** The code must be the latest one sent to the saver's phone for this request. */
  private async checkPayoutCode(id: string, code: string, actor: AuthUser) {
    const w = await this.prisma.withdrawalRequest.findUnique({
      where: { id },
      select: {
        requestedById: true,
        saver: { select: { id: true, phone: true } },
      },
    });
    if (!w) throw new NotFoundException('Withdrawal not found');
    assertNotRequester(w, actor, 'pay out');
    return this.otp.check(w.saver, 'WITHDRAWAL_PAYOUT', code, id);
  }

  private async payOutIn(
    tx: Db,
    id: string,
    dto: PayOutDto,
    actor: AuthUser,
    fromCashInHand: boolean,
    otpId: string | undefined,
  ) {
    if (actor.deviceId) {
      await this.devices.assertUsable(actor.deviceId, actor.id, tx);
    }
    // The Admin first (as collections and handovers do), then the account.
    if (fromCashInHand) {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR UPDATE`;
    }
    const w = await this.load(tx, id);
    assertNotRequester(w, actor, 'pay out');
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${w.accountId} FOR UPDATE`;
    const cur = w.currencyCode;
    const dp = w.account.currency.decimalPlaces;

    if (w.account.status !== 'ACTIVE') {
      throw new BadRequestException(
        `This account is ${w.account.status.toLowerCase()}`,
      );
    }
    const balance = await this.ledger.balance(w.accountId, tx);
    if (w.amount.greaterThan(balance)) {
      throw new BadRequestException(
        `The balance is ${cur} ${Money.format(balance, dp)}; it can't pay out ${cur} ${Money.format(w.amount, dp)}`,
      );
    }
    let heldBefore: Prisma.Decimal | undefined;
    if (fromCashInHand) {
      heldBefore = await this.cash.heldBy(actor.id, cur, tx);
      if (w.amount.greaterThan(heldBefore)) {
        throw new BadRequestException(
          `You hold ${cur} ${Money.format(heldBefore, dp)}; you can't pay out ${cur} ${Money.format(w.amount, dp)}`,
        );
      }
    }

    // Used up only if the payout is saved.
    if (otpId) await this.otp.consume(otpId, tx);

    const now = new Date();
    const entry = await tx.ledgerEntry.create({
      data: {
        accountId: w.accountId,
        type: 'WITHDRAWAL',
        direction: 'DEBIT',
        amount: w.amount,
        status: 'APPROVED',
        receiptNumber: LedgerService.receiptNumber('WD', now),
        description: 'Cash withdrawal',
        createdById: actor.id,
        occurredAt: now,
      },
    });
    const balanceAfter = balance.minus(w.amount);
    await this.move(tx, w, [...OPEN], {
      status: 'PAID',
      // Paying a PENDING request approves it too.
      ...(w.status === 'PENDING'
        ? { reviewedById: actor.id, reviewedAt: now }
        : {}),
      payoutOtpId: otpId ?? null,
      payoutCodeSkipReason: dto.skipCodeReason ?? null,
      paidOutById: actor.id,
      paidOutAt: now,
      fromCashInHand,
      balanceAfter,
      deviceId: actor.deviceId,
      latitude: dto.latitude,
      longitude: dto.longitude,
      ledgerEntryId: entry.id,
    });

    await this.notifications.notify(
      {
        userId: w.saverId,
        type: 'withdrawal_paid',
        title: 'Withdrawal paid',
        body: `${cur} ${Money.format(w.amount, dp)} withdrawn. New balance: ${cur} ${Money.format(balanceAfter, dp)}. Receipt no. ${entry.receiptNumber}`,
        data: { withdrawalId: id, accountId: w.accountId },
        sms: true,
      },
      tx,
    );
    await this.audit.record(
      {
        actorId: actor.id,
        action: 'withdrawal.pay',
        entityType: 'withdrawal_request',
        entityId: id,
        before: { status: w.status },
        after: {
          status: 'PAID',
          confirmedWithCode: !!otpId,
          ...(dto.skipCodeReason
            ? { codeSkippedReason: dto.skipCodeReason }
            : {}),
          receiptNumber: entry.receiptNumber,
          balanceAfter: balanceAfter.toString(),
          fromCashInHand,
          ...(heldBefore ? { heldBefore: heldBefore.toString() } : {}),
        },
        deviceId: actor.deviceId,
        latitude: dto.latitude?.toString(),
        longitude: dto.longitude?.toString(),
      },
      tx,
    );
  }

  // ---------- helpers ----------

  /**
   * Saves a request on `saverId`'s account. `actor` is the saver, or staff
   * asking for them. Never for more than the saver can still ask for.
   */
  private async createIn(
    tx: Db,
    dto: RequestWithdrawalDto,
    actor: AuthUser,
    saverId: string,
  ) {
    const amount = Money.of(dto.amount);
    const forSaver = actor.id !== saverId;
    if (forSaver && actor.deviceId) {
      await this.devices.assertUsable(actor.deviceId, actor.id, tx);
    }
    // One request at a time per account, so two can't both pass the check.
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${dto.accountId} FOR UPDATE`;
    const account = await tx.account.findFirst({
      where: { id: dto.accountId, ownerId: saverId },
      include: { currency: true },
    });
    if (!account) throw new NotFoundException('Account not found');
    if (account.status !== 'ACTIVE') {
      throw new BadRequestException(
        `This account is ${account.status.toLowerCase()}`,
      );
    }
    const { code, decimalPlaces: dp } = account.currency;
    if (!Money.isValidAmount(amount, dp)) {
      throw new BadRequestException(
        dp === 0
          ? `${code} amounts must be whole numbers above 0`
          : `${code} amounts must be above 0 with at most ${dp} decimals`,
      );
    }
    const available = await this.available(account.id, tx);
    if (amount.greaterThan(available)) {
      const who = forSaver ? 'The saver' : 'You';
      throw new BadRequestException(
        available.greaterThan(0)
          ? `${who} can withdraw at most ${code} ${Money.format(available, dp)}`
          : 'There is nothing to withdraw from this account',
      );
    }

    const request = await tx.withdrawalRequest.create({
      data: {
        saverId,
        accountId: account.id,
        currencyCode: code,
        amount,
        saverNote: dto.note,
        requestedById: forSaver ? actor.id : null,
      },
    });
    await this.audit.record(
      {
        actorId: actor.id,
        action: forSaver
          ? 'withdrawal.request_for_saver'
          : 'withdrawal.request',
        entityType: 'withdrawal_request',
        entityId: request.id,
        after: {
          ...(forSaver ? { saverId } : {}),
          accountId: account.id,
          currency: code,
          amount: amount.toString(),
          availableBefore: available.toString(),
        },
        ...(forSaver ? { deviceId: actor.deviceId } : {}),
      },
      tx,
    );
    if (forSaver) {
      // The saver's check that nobody asks in their name without them.
      const staff = await tx.user.findUnique({
        where: { id: actor.id },
        select: { fullName: true },
      });
      await this.notifications.notify(
        {
          userId: saverId,
          type: 'withdrawal_requested_for_you',
          title: 'Withdrawal requested',
          body: `${staff?.fullName ?? 'Staff'} asked to withdraw ${code} ${Money.format(amount, dp)} from your savings for you. If you did not ask for this, contact ${this.organisation} at once.`,
          data: { withdrawalId: request.id, accountId: account.id },
          sms: true,
        },
        tx,
      );
    }
    return request.id;
  }

  /** What the saver can still ask for: balance minus requests not yet paid out. */
  async available(accountId: string, db: Db = this.prisma) {
    const available = await this.ledger.available([accountId], db);
    return available.get(accountId) ?? Money.zero();
  }

  private async load(tx: Db, id: string) {
    const w = await tx.withdrawalRequest.findUnique({
      where: { id },
      include: { account: { include: { currency: true } } },
    });
    if (!w) throw new NotFoundException('Withdrawal not found');
    return w;
  }

  /** Changes the status only if it is still one of `from`, so two reviewers can't both act. */
  private async move(
    tx: Db,
    w: { id: string; status: string },
    from: ('PENDING' | 'APPROVED')[],
    data: Prisma.WithdrawalRequestUncheckedUpdateManyInput & {
      status: 'APPROVED' | 'REJECTED' | 'PAID';
    },
  ) {
    const { count } = await tx.withdrawalRequest.updateMany({
      where: { id: w.id, status: { in: from } },
      data,
    });
    if (count === 0) {
      throw new ConflictException(
        `This withdrawal is ${w.status.toLowerCase()}; it can't be ${data.status.toLowerCase()}`,
      );
    }
  }

  private async page(
    where: Prisma.WithdrawalRequestWhereInput,
    query: { cursor?: string; limit: number },
    forSaver: boolean,
  ) {
    const rows = await this.prisma.withdrawalRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: WITHDRAWAL_INCLUDE,
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((w) => toView(w, forSaver)),
    };
  }
}

/** Amounts plain and with commas. Savers don't get staff-only details (device, GPS). */
function toView(w: WithdrawalWithLinks, forSaver: boolean) {
  const dp = w.account.currency.decimalPlaces;
  const paid = w.status === 'PAID';
  return {
    id: w.id,
    status: w.status,
    saver: forSaver
      ? undefined
      : {
          id: w.saver.id,
          fullName: w.saver.fullName,
          phone: w.saver.phone,
          customerNumber: w.saver.saverProfile?.customerNumber ?? null,
        },
    accountId: w.accountId,
    accountNumber: w.account.accountNumber,
    currency: w.currencyCode,
    amount: Money.toApi(w.amount, dp),
    amountFormatted: Money.format(w.amount, dp),
    note: w.saverNote,
    /** Staff who asked for the saver; null when the saver asked from the app. */
    requestedBy: w.requestedBy,
    createdAt: w.createdAt,
    reviewedBy: w.reviewedBy,
    reviewedAt: w.reviewedAt,
    rejectionReason: w.rejectionReason,
    cancelledAt: w.cancelledAt,
    payout: paid
      ? {
          receiptNumber: w.ledgerEntry?.receiptNumber ?? null,
          reversal: w.ledgerEntry?.reversals[0] ?? null,
          paidOutBy: w.paidOutBy,
          paidOutAt: w.paidOutAt,
          balanceAfter: w.balanceAfter ? Money.toApi(w.balanceAfter, dp) : null,
          balanceAfterFormatted: w.balanceAfter
            ? Money.format(w.balanceAfter, dp)
            : null,
          ...(forSaver
            ? {}
            : {
                fromCashInHand: w.fromCashInHand,
                /** The saver gave the code from their phone. */
                confirmedWithCode: w.payoutOtpId !== null,
                /** Why the Super Admin paid without the code. */
                codeSkippedReason: w.payoutCodeSkipReason,
                deviceId: w.deviceId,
                latitude: w.latitude?.toString() ?? null,
                longitude: w.longitude?.toString() ?? null,
              }),
        }
      : null,
  };
}

/** Whoever asked on the saver's behalf can't also approve or pay it out. */
function assertNotRequester(
  w: { requestedById: string | null },
  actor: AuthUser,
  what: string,
) {
  if (w.requestedById === actor.id) {
    throw new ForbiddenException(
      `You asked for this withdrawal for the saver, so someone else must ${what} it`,
    );
  }
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
