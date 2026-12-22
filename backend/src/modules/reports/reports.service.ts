import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Money } from '../../common/money/money.js';
import { businessDayOf } from '../../common/time/business-day.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  amounts,
  cashInHand,
  CashInHandService,
} from '../cash-handovers/cash-in-hand.service.js';
import type {
  AgentRangeQueryDto,
  CollectionMapQueryDto,
  DateRangeQueryDto,
  ReconciliationQueryDto,
  SavingsTotalsQueryDto,
} from './dto/report.dto.js';
import { asDbDate, dateInZone, period, toDateString } from './report-period.js';

/** Longest range for the day-by-day and per-Admin reports. */
export const MAX_RANGE_DAYS = 366;
/** Longest range for the collection map. */
export const MAX_MAP_DAYS = 92;

/** What MySQL hands back for SUM() over a DECIMAL column. */
type DecimalLike = Prisma.Decimal | string | number;

/** One row of a raw "per quarter hour" total. */
interface SlotRow {
  /** Minutes since 1970-01-01 UTC, divided by 15. */
  slot: bigint | number;
  currency: string;
  status?: string;
  n: bigint | number;
  total: DecimalLike | null;
}

const SLOT_MS = 15 * 60_000;
/**
 * An instant as MySQL writes a UTC DATETIME(3), for raw queries: Prisma
 * stores DateTime columns in UTC, and a plain string compares the same
 * whatever the connection's time zone.
 */
export const sqlTime = (at: Date) =>
  at.toISOString().slice(0, 23).replace('T', ' ');
const dec = (v: DecimalLike | null | undefined) =>
  v === null || v === undefined ? Money.zero() : Money.of(v);
const byName = (
  a: { fullName: string | null },
  b: { fullName: string | null },
) => (a.fullName ?? '').localeCompare(b.fullName ?? '');

/**
 * Reports for the Super Admin and Admins. Everything is read from the
 * records each time (ledger, collections, withdrawals, handovers, end-of-day
 * declarations); nothing is stored or cached. Dates are business days in
 * BUSINESS_TIMEZONE. Admins only ever get their own figures.
 */
@Injectable()
export class ReportsService {
  private readonly timeZone: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cash: CashInHandService,
    config: ConfigService,
  ) {
    this.timeZone = config.get<string>('BUSINESS_TIMEZONE', 'Africa/Kampala');
  }

  /**
   * Super Admin: all savings per currency (sum of every account's ledger
   * balance), accounts per status, what savers have asked to withdraw and
   * the cash Admins still hold. With `date`, balances and cash in hand are
   * as at the end of that business day.
   */
  async savingsTotals(query: SavingsTotalsQueryDto) {
    let at: Date | undefined;
    if (query.date) {
      const day = businessDayOf(query.date, this.timeZone);
      if (day.start.getTime() > Date.now()) {
        throw new BadRequestException('date is in the future');
      }
      at = day.end;
    }

    const [currencies, balances, accounts, cash, held, savers] =
      await Promise.all([
        this.prisma.currency.findMany({ orderBy: { code: 'asc' } }),
        this.prisma.$queryRaw<
          { currency: string; total: DecimalLike | null }[]
        >`
          SELECT a.currencyCode AS currency,
                 SUM(CASE WHEN le.direction = 'CREDIT' THEN le.amount ELSE -le.amount END) AS total
          FROM ledger_entries le
          JOIN accounts a ON a.id = le.accountId
          WHERE le.status = 'APPROVED'
          ${at ? Prisma.sql`AND le.occurredAt < ${sqlTime(at)}` : Prisma.empty}
          GROUP BY a.currencyCode`,
        this.prisma.account.groupBy({
          by: ['currencyCode', 'status'],
          where: at ? { createdAt: { lt: at } } : {},
          _count: { _all: true },
        }),
        this.cash.totals({ to: at }),
        // Requests waiting are only known for now, not for a past date.
        at
          ? Promise.resolve([])
          : this.prisma.withdrawalRequest.groupBy({
              by: ['currencyCode'],
              where: { status: { in: ['PENDING', 'APPROVED'] } },
              _sum: { amount: true },
            }),
        this.prisma.user.groupBy({
          by: ['status'],
          where: { role: 'SAVER' },
          _count: { _all: true },
        }),
      ]);

    // Inactive currencies only show up while they still hold savings.
    const rows = currencies
      .filter(
        (c) =>
          c.isActive ||
          accounts.some((a) => a.currencyCode === c.code) ||
          balances.some((b) => b.currency === c.code),
      )
      .map((c) => {
        const counts = { ACTIVE: 0, FROZEN: 0, CLOSED: 0 };
        for (const a of accounts) {
          if (a.currencyCode === c.code) counts[a.status] = a._count._all;
        }
        const balance = dec(balances.find((b) => b.currency === c.code)?.total);
        const withAdmins = cash
          .filter((t) => t.currencyCode === c.code)
          .reduce((sum, t) => sum.plus(cashInHand(t)), Money.zero());
        const heldRow = held.find((h) => h.currencyCode === c.code);
        const accountsTotal = counts.ACTIVE + counts.FROZEN + counts.CLOSED;
        return {
          currency: c.code,
          name: c.name,
          isActive: c.isActive,
          accounts: { ...counts, total: accountsTotal },
          ...amounts(
            {
              balance,
              // Asked for but not paid yet; still part of the balance.
              heldForWithdrawals: at ? null : dec(heldRow?._sum.amount),
              // Collected but not handed over yet; also part of the balance.
              cashWithAdmins: withAdmins,
            },
            c.decimalPlaces,
          ),
        };
      });

    const saverCounts = { PENDING: 0, ACTIVE: 0, SUSPENDED: 0, DEACTIVATED: 0 };
    for (const s of savers) saverCounts[s.status] = s._count._all;

    return {
      asOf: at ? query.date : null,
      timeZone: this.timeZone,
      savers: saverCounts,
      currencies: rows,
    };
  }

  /**
   * What is waiting for someone to act, with the oldest item's date. Admins
   * get what they can act on (saver approvals, withdrawals); the Super
   * Admin also gets collections above a limit, reversals, handovers and
   * end-of-day declarations to review.
   */
  async pendingApprovals(actor: AuthUser) {
    const p = this.prisma;
    const item = (kind: string, count: number, oldest: Date | null) => ({
      kind,
      count,
      oldest: count > 0 ? oldest : null,
    });

    const [savers, toApprove, toPay] = await Promise.all([
      p.user.aggregate({
        where: { role: 'SAVER', status: 'PENDING' },
        _count: { _all: true },
        _min: { createdAt: true },
      }),
      p.withdrawalRequest.aggregate({
        where: { status: 'PENDING' },
        _count: { _all: true },
        _min: { createdAt: true },
      }),
      p.withdrawalRequest.aggregate({
        where: { status: 'APPROVED' },
        _count: { _all: true },
        _min: { reviewedAt: true },
      }),
    ]);
    const items = [
      item('saver_registrations', savers._count._all, savers._min.createdAt),
      item(
        'withdrawals_to_approve',
        toApprove._count._all,
        toApprove._min.createdAt,
      ),
      item('withdrawals_to_pay', toPay._count._all, toPay._min.reviewedAt),
    ];

    if (actor.role === 'SUPER_ADMIN') {
      const [collections, reversals, handovers, dayEnds] = await Promise.all([
        p.ledgerEntry.aggregate({
          where: { type: 'COLLECTION', status: 'PENDING' },
          _count: { _all: true },
          _min: { createdAt: true },
        }),
        p.ledgerEntry.aggregate({
          where: { type: 'REVERSAL', status: 'PENDING' },
          _count: { _all: true },
          _min: { createdAt: true },
        }),
        p.cashHandover.aggregate({
          where: { status: 'SUBMITTED' },
          _count: { _all: true },
          _min: { handedOverAt: true },
        }),
        p.agentDailySummary.aggregate({
          where: { status: 'SUBMITTED' },
          _count: { _all: true },
          _min: { submittedAt: true },
        }),
      ]);
      items.push(
        item(
          'collections_above_limit',
          collections._count._all,
          collections._min.createdAt,
        ),
        item('reversals', reversals._count._all, reversals._min.createdAt),
        item(
          'handovers_to_confirm',
          handovers._count._all,
          handovers._min.handedOverAt,
        ),
        item(
          'day_ends_to_review',
          dayEnds._count._all,
          dayEnds._min.submittedAt,
        ),
      );
    }

    return { total: items.reduce((n, i) => n + i.count, 0), items };
  }

  /**
   * Collections and withdrawals paid out, per currency and business day,
   * with every day of the range listed (zero when nothing happened). For
   * an Admin: the cash they collected and the withdrawals they paid.
   * Rejected collections are left out; ones waiting for approval are in
   * and also shown on their own.
   */
  async activity(query: AgentRangeQueryDto, actor: AuthUser) {
    const range = period(query, this.timeZone, MAX_RANGE_DAYS);
    const agentId = agentFor(actor, query.agentId);
    const currency = query.currencyCode;

    const [collected, paid, places] = await Promise.all([
      this.prisma.$queryRaw<SlotRow[]>`
        SELECT TIMESTAMPDIFF(MINUTE, '1970-01-01 00:00:00', c.collectedAt) DIV 15 AS slot,
               c.currencyCode AS currency,
               le.status AS status,
               COUNT(*) AS n,
               SUM(c.amount) AS total
        FROM collections c
        JOIN ledger_entries le ON le.id = c.ledgerEntryId
        WHERE c.collectedAt >= ${sqlTime(range.start)} AND c.collectedAt < ${sqlTime(range.end)}
          AND le.status <> 'REJECTED'
          ${agentId ? Prisma.sql`AND c.agentId = ${agentId}` : Prisma.empty}
          ${currency ? Prisma.sql`AND c.currencyCode = ${currency}` : Prisma.empty}
        GROUP BY slot, c.currencyCode, le.status`,
      this.prisma.$queryRaw<SlotRow[]>`
        SELECT TIMESTAMPDIFF(MINUTE, '1970-01-01 00:00:00', w.paidOutAt) DIV 15 AS slot,
               w.currencyCode AS currency,
               COUNT(*) AS n,
               SUM(w.amount) AS total
        FROM withdrawal_requests w
        WHERE w.status = 'PAID'
          AND w.paidOutAt >= ${sqlTime(range.start)} AND w.paidOutAt < ${sqlTime(range.end)}
          ${agentId ? Prisma.sql`AND w.paidOutById = ${agentId}` : Prisma.empty}
          ${currency ? Prisma.sql`AND w.currencyCode = ${currency}` : Prisma.empty}
        GROUP BY slot, w.currencyCode`,
      this.cash.decimalPlaces(),
    ]);

    interface Day {
      collectionsCount: number;
      collections: Prisma.Decimal;
      pendingCollections: Prisma.Decimal;
      withdrawalsCount: number;
      withdrawals: Prisma.Decimal;
    }
    const empty = (): Day => ({
      collectionsCount: 0,
      collections: Money.zero(),
      pendingCollections: Money.zero(),
      withdrawalsCount: 0,
      withdrawals: Money.zero(),
    });
    // currency -> date -> totals
    const series = new Map<string, Map<string, Day>>();
    if (currency && places.has(currency)) series.set(currency, new Map());
    const toDate = dateInZone(this.timeZone);
    const dayOf = (row: SlotRow) => {
      let days = series.get(row.currency);
      if (!days) {
        days = new Map();
        series.set(row.currency, days);
      }
      const date = toDate(new Date(Number(row.slot) * SLOT_MS));
      let day = days.get(date);
      if (!day) {
        day = empty();
        days.set(date, day);
      }
      return day;
    };
    for (const row of collected) {
      const day = dayOf(row);
      day.collectionsCount += Number(row.n);
      day.collections = day.collections.plus(dec(row.total));
      if (row.status === 'PENDING') {
        day.pendingCollections = day.pendingCollections.plus(dec(row.total));
      }
    }
    for (const row of paid) {
      const day = dayOf(row);
      day.withdrawalsCount += Number(row.n);
      day.withdrawals = day.withdrawals.plus(dec(row.total));
    }

    const view = (d: Day, dp: number) => ({
      collectionsCount: d.collectionsCount,
      withdrawalsCount: d.withdrawalsCount,
      ...amounts(
        {
          collections: d.collections,
          pendingCollections: d.pendingCollections,
          withdrawals: d.withdrawals,
          // Cash in minus cash out.
          net: d.collections.minus(d.withdrawals),
        },
        dp,
      ),
    });

    const currencies = [...series.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, days]) => {
        const dp = places.get(code) ?? 2;
        const total = empty();
        for (const d of days.values()) {
          total.collectionsCount += d.collectionsCount;
          total.collections = total.collections.plus(d.collections);
          total.pendingCollections = total.pendingCollections.plus(
            d.pendingCollections,
          );
          total.withdrawalsCount += d.withdrawalsCount;
          total.withdrawals = total.withdrawals.plus(d.withdrawals);
        }
        return {
          currency: code,
          totals: view(total, dp),
          days: range.days.map((date) => ({
            date,
            ...view(days.get(date) ?? empty(), dp),
          })),
        };
      });

    return {
      from: range.from,
      to: range.to,
      timeZone: this.timeZone,
      agentId: agentId ?? null,
      currencies,
    };
  }

  /**
   * Super Admin: collections per Admin over a range, per currency: how
   * many, how much, how much is waiting for approval, how many savers they
   * served, the withdrawals they paid out, and the cash they hold now.
   * Every Admin who isn't deactivated is listed, even with nothing to show.
   */
  async agents(query: DateRangeQueryDto) {
    const range = period(query, this.timeZone, MAX_RANGE_DAYS);
    const currencyCode = query.currencyCode;
    const window = { gte: range.start, lt: range.end };
    const taken = {
      currencyCode,
      collectedAt: window,
      ledgerEntry: { is: { status: { not: 'REJECTED' as const } } },
    };

    const [collected, pending, served, paid, cash, admins, places] =
      await Promise.all([
        this.prisma.collection.groupBy({
          by: ['agentId', 'currencyCode'],
          where: taken,
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.collection.groupBy({
          by: ['agentId', 'currencyCode'],
          where: { ...taken, ledgerEntry: { is: { status: 'PENDING' } } },
          _sum: { amount: true },
        }),
        this.prisma.collection.groupBy({
          by: ['agentId', 'currencyCode', 'saverId'],
          where: taken,
        }),
        this.prisma.withdrawalRequest.groupBy({
          by: ['paidOutById', 'currencyCode'],
          where: {
            status: 'PAID',
            currencyCode,
            paidOutAt: window,
            paidOutById: { not: null },
          },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.cash.totals({ currencyCode }),
        this.prisma.user.findMany({
          where: { role: 'ADMIN', status: { not: 'DEACTIVATED' } },
          select: staffSelect,
        }),
        this.cash.decimalPlaces(),
      ]);

    interface Row {
      collectionsCount: number;
      collections: Prisma.Decimal;
      pendingCollections: Prisma.Decimal;
      saversServed: number;
      withdrawalsPaidCount: number;
      withdrawalsPaid: Prisma.Decimal;
      cashInHand: Prisma.Decimal;
    }
    const rows = new Map<string, Map<string, Row>>();
    const row = (agentId: string, code: string) => {
      let byCurrency = rows.get(agentId);
      if (!byCurrency) {
        byCurrency = new Map();
        rows.set(agentId, byCurrency);
      }
      let r = byCurrency.get(code);
      if (!r) {
        r = {
          collectionsCount: 0,
          collections: Money.zero(),
          pendingCollections: Money.zero(),
          saversServed: 0,
          withdrawalsPaidCount: 0,
          withdrawalsPaid: Money.zero(),
          cashInHand: Money.zero(),
        };
        byCurrency.set(code, r);
      }
      return r;
    };
    for (const g of collected) {
      const r = row(g.agentId, g.currencyCode);
      r.collectionsCount = g._count._all;
      r.collections = dec(g._sum.amount);
    }
    for (const g of pending) {
      row(g.agentId, g.currencyCode).pendingCollections = dec(g._sum.amount);
    }
    for (const g of served) row(g.agentId, g.currencyCode).saversServed += 1;
    for (const g of paid) {
      if (!g.paidOutById) continue;
      const r = row(g.paidOutById, g.currencyCode);
      r.withdrawalsPaidCount = g._count._all;
      r.withdrawalsPaid = dec(g._sum.amount);
    }
    for (const t of cash) {
      const held = cashInHand(t);
      if (!held.isZero()) row(t.agentId, t.currencyCode).cashInHand = held;
    }

    // People who collected or paid out but aren't active Admins any more,
    // and the Super Admin, who can collect too.
    const known = new Set(admins.map((a) => a.id));
    const others = [...rows.keys()].filter((id) => !known.has(id));
    const extra = others.length
      ? await this.prisma.user.findMany({
          where: { id: { in: others } },
          select: staffSelect,
        })
      : [];

    const totals = new Map<string, Row>();
    const agents = [...admins, ...extra].sort(byName).map((agent) => {
      const byCurrency = rows.get(agent.id) ?? new Map<string, Row>();
      return {
        agent,
        currencies: [...byCurrency.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([code, r]) => {
            const t = totals.get(code) ?? {
              collectionsCount: 0,
              collections: Money.zero(),
              pendingCollections: Money.zero(),
              saversServed: 0,
              withdrawalsPaidCount: 0,
              withdrawalsPaid: Money.zero(),
              cashInHand: Money.zero(),
            };
            t.collectionsCount += r.collectionsCount;
            t.collections = t.collections.plus(r.collections);
            t.pendingCollections = t.pendingCollections.plus(
              r.pendingCollections,
            );
            t.withdrawalsPaidCount += r.withdrawalsPaidCount;
            t.withdrawalsPaid = t.withdrawalsPaid.plus(r.withdrawalsPaid);
            t.cashInHand = t.cashInHand.plus(r.cashInHand);
            totals.set(code, t);
            return this.agentRow(code, r, places.get(code) ?? 2);
          }),
      };
    });

    return {
      from: range.from,
      to: range.to,
      timeZone: this.timeZone,
      agents,
      // saversServed is per Admin; a saver served by two Admins would be
      // counted twice, so it isn't totalled.
      totals: [...totals.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, t]) => {
          const { saversServed: _, ...rest } = this.agentRow(
            code,
            t,
            places.get(code) ?? 2,
          );
          return rest;
        }),
    };
  }

  /**
   * End-of-day differences over a range: per Admin and currency, the days
   * declared, shortages and overages, and what still needs review; then
   * every day that didn't balance or was flagged, and handovers flagged in
   * the range. Admins get their own. Days an Admin never declared are on
   * the day-end screen (status NOT_SUBMITTED), not here.
   */
  async reconciliation(query: ReconciliationQueryDto, actor: AuthUser) {
    const range = period(query, this.timeZone, MAX_RANGE_DAYS);
    const agentId = agentFor(actor, query.agentId);
    const currencyCode = query.currencyCode;

    const [summaries, handovers, places] = await Promise.all([
      this.prisma.agentDailySummary.findMany({
        where: {
          agentId,
          currencyCode,
          status: query.status,
          businessDate: {
            gte: asDbDate(range.from),
            lte: asDbDate(range.to),
          },
        },
        orderBy: [{ businessDate: 'desc' }, { currencyCode: 'asc' }],
      }),
      this.prisma.cashHandover.findMany({
        where: {
          agentId,
          currencyCode,
          status: 'FLAGGED',
          handedOverAt: { gte: range.start, lt: range.end },
        },
        orderBy: { handedOverAt: 'desc' },
        select: {
          id: true,
          agentId: true,
          currencyCode: true,
          amount: true,
          method: true,
          reference: true,
          note: true,
          handedOverAt: true,
          reviewedAt: true,
        },
      }),
      this.cash.decimalPlaces(),
    ]);

    const agentIds = [
      ...new Set([
        ...summaries.map((s) => s.agentId),
        ...handovers.map((h) => h.agentId),
      ]),
    ];
    const people = agentIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: agentIds } },
          select: { id: true, fullName: true },
        })
      : [];
    const names = new Map(people.map((a) => [a.id, a.fullName]));
    const agent = (id: string) => ({ id, fullName: names.get(id) ?? null });

    interface Total {
      agentId: string;
      currency: string;
      daysDeclared: number;
      daysShort: number;
      shortage: Prisma.Decimal;
      daysOver: number;
      overage: Prisma.Decimal;
      awaitingReview: number;
      flagged: number;
      reconciled: number;
    }
    const totals = new Map<string, Total>();
    for (const s of summaries) {
      const key = `${s.agentId}|${s.currencyCode}`;
      let t = totals.get(key);
      if (!t) {
        t = {
          agentId: s.agentId,
          currency: s.currencyCode,
          daysDeclared: 0,
          daysShort: 0,
          shortage: Money.zero(),
          daysOver: 0,
          overage: Money.zero(),
          awaitingReview: 0,
          flagged: 0,
          reconciled: 0,
        };
        totals.set(key, t);
      }
      if (s.declaredAmount !== null) t.daysDeclared += 1;
      if (s.difference?.lessThan(0)) {
        t.daysShort += 1;
        t.shortage = t.shortage.plus(s.difference.abs());
      } else if (s.difference?.greaterThan(0)) {
        t.daysOver += 1;
        t.overage = t.overage.plus(s.difference);
      }
      if (s.status === 'SUBMITTED') t.awaitingReview += 1;
      if (s.status === 'FLAGGED') t.flagged += 1;
      if (s.status === 'RECONCILED') t.reconciled += 1;
    }

    return {
      from: range.from,
      to: range.to,
      timeZone: this.timeZone,
      agentId: agentId ?? null,
      totals: [...totals.values()]
        .map((t) => ({
          agent: agent(t.agentId),
          currency: t.currency,
          daysDeclared: t.daysDeclared,
          daysShort: t.daysShort,
          daysOver: t.daysOver,
          awaitingReview: t.awaitingReview,
          flagged: t.flagged,
          reconciled: t.reconciled,
          ...amounts(
            {
              shortage: t.shortage,
              overage: t.overage,
              // overage - shortage: negative means cash is missing overall.
              net: t.overage.minus(t.shortage),
            },
            places.get(t.currency) ?? 2,
          ),
        }))
        .sort(
          (a, b) =>
            byName(a.agent, b.agent) || a.currency.localeCompare(b.currency),
        ),
      // Only the days that need attention: a difference, or a flag.
      days: summaries
        .filter(
          (s) =>
            s.status === 'FLAGGED' ||
            (s.difference !== null && !s.difference.isZero()),
        )
        .map((s) => ({
          summaryId: s.id,
          date: toDateString(s.businessDate),
          agent: agent(s.agentId),
          currency: s.currencyCode,
          status: s.status,
          ...amounts(
            {
              expected: s.expectedAmount,
              declared: s.declaredAmount,
              difference: s.difference,
            },
            places.get(s.currencyCode) ?? 2,
          ),
          agentNote: s.agentNote,
          reviewNote: s.note,
          submittedAt: s.submittedAt,
          reviewedAt: s.reviewedAt,
        })),
      flaggedHandovers: handovers.map((h) => ({
        id: h.id,
        agent: agent(h.agentId),
        currency: h.currencyCode,
        ...amounts({ amount: h.amount }, places.get(h.currencyCode) ?? 2),
        method: h.method,
        reference: h.reference,
        note: h.note,
        handedOverAt: h.handedOverAt,
        reviewedAt: h.reviewedAt,
      })),
    };
  }

  /**
   * Where cash was collected: one point per collection with GPS, newest
   * first, for a map. Rejected collections are left out. Admins get their own.
   */
  async collectionMap(query: CollectionMapQueryDto, actor: AuthUser) {
    const range = period(query, this.timeZone, MAX_MAP_DAYS);
    const agentId = agentFor(actor, query.agentId);

    const [rows, places] = await Promise.all([
      this.prisma.collection.findMany({
        where: {
          agentId,
          currencyCode: query.currencyCode,
          collectedAt: { gte: range.start, lt: range.end },
          latitude: { not: null },
          longitude: { not: null },
          ledgerEntry: { is: { status: { not: 'REJECTED' } } },
        },
        orderBy: [{ collectedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        select: {
          id: true,
          amount: true,
          currencyCode: true,
          collectedAt: true,
          latitude: true,
          longitude: true,
          saver: {
            select: {
              id: true,
              fullName: true,
              saverProfile: { select: { customerNumber: true, area: true } },
            },
          },
          agent: { select: { id: true, fullName: true } },
          ledgerEntry: { select: { receiptNumber: true, status: true } },
        },
      }),
      this.cash.decimalPlaces(),
    ]);

    const truncated = rows.length > query.limit;
    return {
      from: range.from,
      to: range.to,
      timeZone: this.timeZone,
      agentId: agentId ?? null,
      // More collections than `limit` in the range: only the newest are here.
      truncated,
      points: rows.slice(0, query.limit).map((c) => ({
        id: c.id,
        receiptNumber: c.ledgerEntry?.receiptNumber ?? null,
        status: c.ledgerEntry?.status ?? null,
        currency: c.currencyCode,
        ...amounts({ amount: c.amount }, places.get(c.currencyCode) ?? 2),
        collectedAt: c.collectedAt,
        latitude: Number(c.latitude),
        longitude: Number(c.longitude),
        saver: {
          id: c.saver.id,
          fullName: c.saver.fullName,
          customerNumber: c.saver.saverProfile?.customerNumber ?? null,
          area: c.saver.saverProfile?.area ?? null,
        },
        agent: c.agent,
      })),
    };
  }

  private agentRow(
    currency: string,
    r: {
      collectionsCount: number;
      collections: Prisma.Decimal;
      pendingCollections: Prisma.Decimal;
      saversServed: number;
      withdrawalsPaidCount: number;
      withdrawalsPaid: Prisma.Decimal;
      cashInHand: Prisma.Decimal;
    },
    dp: number,
  ) {
    return {
      currency,
      collectionsCount: r.collectionsCount,
      saversServed: r.saversServed,
      withdrawalsPaidCount: r.withdrawalsPaidCount,
      ...amounts(
        {
          collections: r.collections,
          pendingCollections: r.pendingCollections,
          withdrawalsPaid: r.withdrawalsPaid,
          // Now, not at the end of the range.
          cashInHand: r.cashInHand,
        },
        dp,
      ),
    };
  }
}

const staffSelect = {
  id: true,
  fullName: true,
  username: true,
  role: true,
  status: true,
} as const;

/** The Super Admin may pick an Admin (or none: everyone); an Admin always gets their own. */
function agentFor(actor: AuthUser, requested?: string) {
  return actor.role === 'SUPER_ADMIN' ? requested : actor.id;
}
