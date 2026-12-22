import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Money } from '../../common/money/money.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { amounts, CashInHandService } from './cash-in-hand.service.js';
import type {
  ListHandoversQueryDto,
  RecordHandoverDto,
} from './dto/cash.dto.js';

/** A device clock this far ahead of the server is refused. */
const MAX_CLOCK_AHEAD_MS = 5 * 60_000;

const HANDOVER_INCLUDE = {
  agent: { select: { id: true, fullName: true } },
  bankAccount: {
    select: { id: true, bankName: true, branch: true, accountNumber: true },
  },
} satisfies Prisma.CashHandoverInclude;
type HandoverWithLinks = Prisma.CashHandoverGetPayload<{
  include: typeof HANDOVER_INCLUDE;
}>;

/**
 * Cash handovers: an Admin hands collected cash over at the office or banks
 * it, which lowers their cash in hand. The Super Admin confirms each one, or
 * flags it (then its cash counts as still held until it is sorted out).
 */
@Injectable()
export class CashHandoversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cash: CashInHandService,
    private readonly audit: AuditLogsService,
    private readonly devices: DevicesService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Records a handover. Safe to retry with the same idempotency key. It
   * can't be for more cash than the Admin holds in that currency.
   */
  async record(dto: RecordHandoverDto, actor: AuthUser) {
    const repeat = await this.findRepeat(dto, actor);
    if (repeat) return repeat;

    const handedOverAt = new Date(dto.handedOverAt);
    if (handedOverAt.getTime() > Date.now() + MAX_CLOCK_AHEAD_MS) {
      throw new BadRequestException(
        "handedOverAt is in the future: check the device's date and time",
      );
    }
    const amount = Money.of(dto.amount);
    const currency = await this.prisma.currency.findUnique({
      where: { code: dto.currencyCode },
    });
    if (!currency) throw new BadRequestException('Unknown currency');
    if (!Money.isValidAmount(amount, currency.decimalPlaces)) {
      throw new BadRequestException(
        `${currency.code} amounts must be above 0 with at most ${currency.decimalPlaces} decimals`,
      );
    }
    await this.checkMethod(dto);

    try {
      const id = await this.prisma.$transaction(async (tx) => {
        if (actor.deviceId) {
          await this.devices.assertUsable(actor.deviceId, actor.id, tx);
        }
        // One handover at a time per Admin, so two can't both pass the check.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR UPDATE`;
        const held = await this.cash.heldBy(actor.id, currency.code, tx);
        if (amount.greaterThan(held)) {
          const dp = currency.decimalPlaces;
          throw new BadRequestException(
            `You hold ${currency.code} ${Money.format(held, dp)}; you can't hand over ${currency.code} ${Money.format(amount, dp)}`,
          );
        }

        const handover = await tx.cashHandover.create({
          data: {
            idempotencyKey: dto.idempotencyKey,
            agentId: actor.id,
            currencyCode: currency.code,
            amount,
            method: dto.method,
            bankAccountId: dto.bankAccountId,
            reference: dto.reference,
            deviceId: actor.deviceId,
            latitude: dto.latitude,
            longitude: dto.longitude,
            handedOverAt,
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'cash_handover.record',
            entityType: 'cash_handover',
            entityId: handover.id,
            after: {
              currency: currency.code,
              amount: amount.toString(),
              method: dto.method,
              bankAccountId: dto.bankAccountId ?? null,
              reference: dto.reference ?? null,
              heldBefore: held.toString(),
            },
            deviceId: actor.deviceId,
            latitude: dto.latitude?.toString(),
            longitude: dto.longitude?.toString(),
          },
          tx,
        );
        return handover.id;
      });
      return this.get(id, actor);
    } catch (e) {
      if (isUniqueViolation(e)) {
        const raced = await this.findRepeat(dto, actor);
        if (raced) return raced;
      }
      throw e;
    }
  }

  /** Handovers, newest first. Admins only ever see their own. */
  async list(query: ListHandoversQueryDto, actor: AuthUser) {
    const rows = await this.prisma.cashHandover.findMany({
      where: {
        agentId: actor.role === 'SUPER_ADMIN' ? query.agentId : actor.id,
        status: query.status,
        currencyCode: query.currency,
        handedOverAt:
          query.from || query.to
            ? {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lt: new Date(query.to) } : {}),
              }
            : undefined,
      },
      orderBy: [{ handedOverAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: HANDOVER_INCLUDE,
    });
    const places = await this.cash.decimalPlaces();
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((h) => toView(h, places.get(h.currencyCode))),
    };
  }

  async get(id: string, actor: AuthUser) {
    const handover = await this.prisma.cashHandover.findFirst({
      where: {
        id,
        ...(actor.role === 'SUPER_ADMIN' ? {} : { agentId: actor.id }),
      },
      include: HANDOVER_INCLUDE,
    });
    if (!handover) throw new NotFoundException('Handover not found');
    const places = await this.cash.decimalPlaces();
    return toView(handover, places.get(handover.currencyCode));
  }

  /** Super Admin confirms the cash arrived (also clears a flag). */
  async confirm(id: string, note: string | undefined, actor: AuthUser) {
    await this.review(id, 'CONFIRMED', ['SUBMITTED', 'FLAGGED'], note, actor);
    return this.get(id, actor);
  }

  /**
   * Super Admin flags a handover that doesn't check out. Its cash counts as
   * still held by the Admin, who is told why.
   */
  async flag(id: string, note: string, actor: AuthUser) {
    const handover = await this.review(
      id,
      'FLAGGED',
      ['SUBMITTED'],
      note,
      actor,
    );
    const places = await this.cash.decimalPlaces();
    await this.notifications.notify({
      userId: handover.agentId,
      type: 'cash_handover_flagged',
      title: 'Handover flagged',
      body: `Your handover of ${handover.currencyCode} ${Money.format(handover.amount, places.get(handover.currencyCode) ?? 2)} was flagged: ${note}`,
      data: { handoverId: id },
    });
    return this.get(id, actor);
  }

  // ---------- helpers ----------

  private async review(
    id: string,
    status: 'CONFIRMED' | 'FLAGGED',
    from: ('SUBMITTED' | 'FLAGGED')[],
    note: string | undefined,
    actor: AuthUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const handover = await tx.cashHandover.findUnique({ where: { id } });
      if (!handover) throw new NotFoundException('Handover not found');
      const { count } = await tx.cashHandover.updateMany({
        where: { id, status: { in: from } },
        data: {
          status,
          note,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });
      if (count === 0) {
        throw new ConflictException(
          `This handover is ${handover.status} and can't be ${status.toLowerCase()}`,
        );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action:
            status === 'CONFIRMED'
              ? 'cash_handover.confirm'
              : 'cash_handover.flag',
          entityType: 'cash_handover',
          entityId: id,
          before: { status: handover.status },
          after: note ? { status, note } : { status },
        },
        tx,
      );
      return handover;
    });
  }

  /** BANK needs an active bank account in the same currency and a slip number; CASH takes no bank account. */
  private async checkMethod(dto: RecordHandoverDto) {
    if (dto.method === 'CASH') {
      if (dto.bankAccountId) {
        throw new BadRequestException(
          'A cash handover has no bank account; use method BANK for a deposit',
        );
      }
      return;
    }
    if (!dto.bankAccountId || !dto.reference) {
      throw new BadRequestException(
        'A bank deposit needs bankAccountId and the deposit slip number (reference)',
      );
    }
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: dto.bankAccountId, isActive: true },
      select: { currencyCode: true },
    });
    if (!account) throw new BadRequestException('Unknown bank account');
    if (account.currencyCode !== dto.currencyCode) {
      throw new BadRequestException(
        `That bank account is for ${account.currencyCode}, not ${dto.currencyCode}`,
      );
    }
  }

  private async findRepeat(dto: RecordHandoverDto, actor: AuthUser) {
    const existing = await this.prisma.cashHandover.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: HANDOVER_INCLUDE,
    });
    if (!existing) return null;
    const same =
      existing.agentId === actor.id &&
      existing.currencyCode === dto.currencyCode &&
      existing.method === dto.method &&
      existing.amount.equals(Money.of(dto.amount));
    if (!same) {
      throw new ConflictException(
        'This idempotency key was already used for a different handover',
      );
    }
    const places = await this.cash.decimalPlaces();
    return toView(existing, places.get(existing.currencyCode));
  }
}

function toView(h: HandoverWithLinks, decimalPlaces = 2) {
  return {
    id: h.id,
    status: h.status,
    agent: h.agent,
    currency: h.currencyCode,
    ...amounts({ amount: h.amount }, decimalPlaces),
    method: h.method,
    bankAccount: h.bankAccount,
    reference: h.reference,
    handedOverAt: h.handedOverAt,
    deviceId: h.deviceId,
    latitude: h.latitude?.toString() ?? null,
    longitude: h.longitude?.toString() ?? null,
    reviewedAt: h.reviewedAt,
    note: h.note,
    createdAt: h.createdAt,
  };
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
