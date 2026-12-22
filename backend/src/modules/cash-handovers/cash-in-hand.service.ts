import { Injectable } from '@nestjs/common';
import { Money } from '../../common/money/money.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type Db = Prisma.TransactionClient;

/** Cash movements for one Admin in one currency over a period. */
export interface CashTotals {
  agentId: string;
  currencyCode: string;
  /** Collections, except rejected ones: the cash was taken. */
  collected: Prisma.Decimal;
  /** Handovers, except flagged ones (a flagged handover's cash counts as still held). */
  handedOver: Prisma.Decimal;
  /** The part of handedOver the Super Admin hasn't confirmed yet. */
  awaitingConfirmation: Prisma.Decimal;
  /** Withdrawals the Admin paid out in cash from what they hold. */
  paidOut: Prisma.Decimal;
  /** The Admin's collections reversed, counted when the reversal took effect. */
  collectionsReversed: Prisma.Decimal;
  /** The Admin's cash payouts reversed (the cash is back with them). */
  payoutsReversed: Prisma.Decimal;
}

/** collected - collectionsReversed - handedOver - paidOut + payoutsReversed. */
export const cashInHand = (t: CashTotals) =>
  t.collected
    .minus(t.collectionsReversed)
    .minus(t.handedOver)
    .minus(t.paidOut)
    .plus(t.payoutsReversed);

export interface TotalsFilter {
  agentId?: string;
  currencyCode?: string;
  from?: Date;
  /** Exclusive. */
  to?: Date;
}

/**
 * Cash in hand: what an Admin should be holding, per currency. Worked out
 * from the records every time, never stored:
 *
 *   cash in hand = collections (not rejected) - handovers (not flagged)
 *                  - withdrawals the Admin paid out in cash
 *                  - their collections reversed + their cash payouts reversed
 *
 * A reversal counts on the day it took effect, not the day of the entry it
 * cancels, so days already reviewed don't change afterwards.
 */
@Injectable()
export class CashInHandService {
  constructor(private readonly prisma: PrismaService) {}

  /** Totals per Admin and currency; Admins and currencies with no movements are left out. */
  async totals(
    filter: TotalsFilter = {},
    db: Db = this.prisma,
  ): Promise<CashTotals[]> {
    const range =
      filter.from || filter.to
        ? {
            ...(filter.from ? { gte: filter.from } : {}),
            ...(filter.to ? { lt: filter.to } : {}),
          }
        : undefined;
    const handoverWhere = {
      agentId: filter.agentId,
      currencyCode: filter.currencyCode,
      handedOverAt: range,
    };

    const [collected, handedOver, unconfirmed, paidOut, reversals] =
      await Promise.all([
        db.collection.groupBy({
          by: ['agentId', 'currencyCode'],
          where: {
            agentId: filter.agentId,
            currencyCode: filter.currencyCode,
            collectedAt: range,
            ledgerEntry: { is: { status: { not: 'REJECTED' } } },
          },
          _sum: { amount: true },
        }),
        db.cashHandover.groupBy({
          by: ['agentId', 'currencyCode'],
          where: { ...handoverWhere, status: { not: 'FLAGGED' } },
          _sum: { amount: true },
        }),
        db.cashHandover.groupBy({
          by: ['agentId', 'currencyCode'],
          where: { ...handoverWhere, status: 'SUBMITTED' },
          _sum: { amount: true },
        }),
        db.withdrawalRequest.groupBy({
          by: ['paidOutById', 'currencyCode'],
          where: {
            paidOutById: filter.agentId ?? { not: null },
            currencyCode: filter.currencyCode,
            paidOutAt: range,
            status: 'PAID',
            fromCashInHand: true,
          },
          _sum: { amount: true },
        }),
        db.ledgerEntry.findMany({
          where: {
            type: 'REVERSAL',
            status: 'APPROVED',
            occurredAt: range,
            account: { currencyCode: filter.currencyCode },
            reverses: {
              OR: [
                { collection: { agentId: filter.agentId } },
                {
                  withdrawalRequest: {
                    paidOutById: filter.agentId ?? { not: null },
                    fromCashInHand: true,
                  },
                },
              ],
            },
          },
          select: {
            amount: true,
            reverses: {
              select: {
                collection: { select: { agentId: true, currencyCode: true } },
                withdrawalRequest: {
                  select: {
                    paidOutById: true,
                    currencyCode: true,
                    fromCashInHand: true,
                  },
                },
              },
            },
          },
        }),
      ]);

    const rows = new Map<string, CashTotals>();
    const row = (agentId: string, currencyCode: string) => {
      const key = `${agentId}|${currencyCode}`;
      let r = rows.get(key);
      if (!r) {
        r = {
          agentId,
          currencyCode,
          collected: Money.zero(),
          handedOver: Money.zero(),
          awaitingConfirmation: Money.zero(),
          paidOut: Money.zero(),
          collectionsReversed: Money.zero(),
          payoutsReversed: Money.zero(),
        };
        rows.set(key, r);
      }
      return r;
    };
    for (const g of collected) {
      row(g.agentId, g.currencyCode).collected = g._sum.amount ?? Money.zero();
    }
    for (const g of handedOver) {
      row(g.agentId, g.currencyCode).handedOver = g._sum.amount ?? Money.zero();
    }
    for (const g of unconfirmed) {
      row(g.agentId, g.currencyCode).awaitingConfirmation =
        g._sum.amount ?? Money.zero();
    }
    for (const g of paidOut) {
      if (!g.paidOutById) continue;
      row(g.paidOutById, g.currencyCode).paidOut =
        g._sum.amount ?? Money.zero();
    }
    for (const r of reversals) {
      const c = r.reverses?.collection;
      const w = r.reverses?.withdrawalRequest;
      if (c) {
        const t = row(c.agentId, c.currencyCode);
        t.collectionsReversed = t.collectionsReversed.plus(r.amount);
      } else if (w?.paidOutById && w.fromCashInHand) {
        const t = row(w.paidOutById, w.currencyCode);
        t.payoutsReversed = t.payoutsReversed.plus(r.amount);
      }
    }
    return [...rows.values()];
  }

  /** One Admin's cash in hand in one currency, now (or at `at`). */
  async heldBy(
    agentId: string,
    currencyCode: string,
    db: Db = this.prisma,
    at?: Date,
  ): Promise<Prisma.Decimal> {
    const [t] = await this.totals({ agentId, currencyCode, to: at }, db);
    return t ? cashInHand(t) : Money.zero();
  }

  /**
   * Cash in hand per Admin and currency, for the app and the Super Admin's
   * reconciliation screen. Admins only ever get their own.
   */
  async overview(actor: AuthUser, agentId?: string) {
    const totals = await this.totals({
      agentId: actor.role === 'SUPER_ADMIN' ? agentId : actor.id,
    });
    const [currencies, agents] = await Promise.all([
      this.decimalPlaces(),
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(totals.map((t) => t.agentId))] } },
        select: { id: true, fullName: true },
      }),
    ]);
    const names = new Map(agents.map((a) => [a.id, a.fullName]));

    return totals
      .map((t) => {
        const dp = currencies.get(t.currencyCode) ?? 2;
        return {
          agent: { id: t.agentId, fullName: names.get(t.agentId) ?? null },
          currency: t.currencyCode,
          ...amounts(
            {
              collected: t.collected,
              handedOver: t.handedOver,
              awaitingConfirmation: t.awaitingConfirmation,
              paidOut: t.paidOut,
              collectionsReversed: t.collectionsReversed,
              payoutsReversed: t.payoutsReversed,
              cashInHand: cashInHand(t),
            },
            dp,
          ),
        };
      })
      .sort(
        (a, b) =>
          (a.agent.fullName ?? '').localeCompare(b.agent.fullName ?? '') ||
          a.currency.localeCompare(b.currency),
      );
  }

  /** Decimal places per currency code. */
  async decimalPlaces(db: Db = this.prisma) {
    const rows = await db.currency.findMany({
      select: { code: true, decimalPlaces: true },
    });
    return new Map(rows.map((c) => [c.code, c.decimalPlaces]));
  }
}

/**
 * Each amount as a plain string and with commas: { cashInHand: "250000",
 * cashInHandFormatted: "250,000", ... }. Nulls stay null.
 */
export function amounts<K extends string>(
  values: Record<K, Prisma.Decimal | null>,
  decimalPlaces: number,
) {
  const out: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(values) as [
    K,
    Prisma.Decimal | null,
  ][]) {
    out[key] = value === null ? null : Money.toApi(value, decimalPlaces);
    out[`${key}Formatted`] =
      value === null ? null : Money.format(value, decimalPlaces);
  }
  return out as Record<K | `${K}Formatted`, string | null>;
}
