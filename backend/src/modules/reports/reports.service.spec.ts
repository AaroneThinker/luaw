import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { addDays, monthPeriod, period } from './report-period.js';
import { ReportsService } from './reports.service.js';

const D = (v: string) => new Prisma.Decimal(v);
const TZ = 'Africa/Kampala';
const config = { get: (_: string, fallback: string) => fallback } as any;
const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};
const admin: AuthUser = { id: 'admin-1', role: 'ADMIN', username: 'grace.a' };

/** The quarter-hour slot MySQL would give for an instant. */
const slot = (iso: string) => BigInt(Math.floor(Date.parse(iso) / 900_000));
/** Every value bound into a raw query, nested fragments included. */
const boundValues = (call: unknown[]) =>
  call
    .slice(1)
    .flatMap((v) =>
      v instanceof Object && 'values' in v ? (v as Prisma.Sql).values : [v],
    );
const sqlText = (call: unknown[]) =>
  [
    ...(call[0] as string[]),
    ...call
      .slice(1)
      .flatMap((v) =>
        v instanceof Object && 'strings' in v ? (v as Prisma.Sql).strings : [],
      ),
  ].join(' ');

const totals = (agentId: string, currencyCode: string, collected: string) => ({
  agentId,
  currencyCode,
  collected: D(collected),
  handedOver: D('0'),
  awaitingConfirmation: D('0'),
  paidOut: D('0'),
  collectionsReversed: D('0'),
  payoutsReversed: D('0'),
});

describe('report periods', () => {
  it('defaults to the last 30 days', () => {
    const p = period({}, TZ, 366);
    expect(p.days).toHaveLength(30);
    expect(p.from).toBe(addDays(p.to, -29));
  });

  it('covers whole business days, both ends included', () => {
    const p = period({ from: '2026-12-01', to: '2026-12-03' }, TZ, 366);
    expect(p.days).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(p.start).toEqual(new Date('2026-11-30T21:00:00Z'));
    expect(p.end).toEqual(new Date('2026-12-03T21:00:00Z'));
  });

  it('refuses backwards, too long and impossible ranges', () => {
    expect(() =>
      period({ from: '2026-12-05', to: '2026-12-01' }, TZ, 366),
    ).toThrow(BadRequestException);
    expect(() =>
      period({ from: '2026-01-01', to: '2026-12-31' }, TZ, 92),
    ).toThrow(/at most 92 days/);
    expect(() =>
      period({ from: '2026-02-30', to: '2026-03-01' }, TZ, 366),
    ).toThrow(/not a real date/);
  });

  it('knows how long months are', () => {
    expect(monthPeriod('2028-02', TZ).to).toBe('2028-02-29');
    expect(monthPeriod('2026-12', TZ)).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
      end: new Date('2026-12-31T21:00:00Z'),
    });
  });
});

describe('ReportsService', () => {
  const aggregate = (count: number, field: string, at: Date | null = null) => ({
    _count: { _all: count },
    _min: { [field]: at },
  });
  const prisma = {
    $queryRaw: vi.fn(),
    currency: { findMany: vi.fn() },
    account: { groupBy: vi.fn() },
    user: { groupBy: vi.fn(), aggregate: vi.fn(), findMany: vi.fn() },
    withdrawalRequest: { groupBy: vi.fn(), aggregate: vi.fn() },
    ledgerEntry: { aggregate: vi.fn() },
    cashHandover: { aggregate: vi.fn(), findMany: vi.fn() },
    agentDailySummary: { aggregate: vi.fn(), findMany: vi.fn() },
    collection: { groupBy: vi.fn(), findMany: vi.fn() },
  } as any;
  const cash = {
    totals: vi.fn(async () => []),
    decimalPlaces: vi.fn(
      async () =>
        new Map([
          ['UGX', 0],
          ['USD', 2],
        ]),
    ),
  } as any;
  const service = new ReportsService(prisma, cash, config);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.collection.groupBy.mockResolvedValue([]);
    prisma.withdrawalRequest.groupBy.mockResolvedValue([]);
  });

  describe('savingsTotals', () => {
    beforeEach(() => {
      prisma.currency.findMany.mockResolvedValue([
        {
          code: 'KES',
          name: 'Kenyan Shilling',
          decimalPlaces: 2,
          isActive: false,
        },
        {
          code: 'UGX',
          name: 'Uganda Shilling',
          decimalPlaces: 0,
          isActive: true,
        },
        { code: 'USD', name: 'US Dollar', decimalPlaces: 2, isActive: true },
      ]);
      prisma.$queryRaw.mockResolvedValue([
        { currency: 'UGX', total: D('12500000') },
        { currency: 'USD', total: '310.5' },
      ]);
      prisma.account.groupBy.mockResolvedValue([
        { currencyCode: 'UGX', status: 'ACTIVE', _count: { _all: 40 } },
        { currencyCode: 'UGX', status: 'FROZEN', _count: { _all: 2 } },
        { currencyCode: 'USD', status: 'ACTIVE', _count: { _all: 3 } },
      ]);
      cash.totals.mockResolvedValue([
        totals('admin-1', 'UGX', '400000'),
        totals('admin-2', 'UGX', '150000'),
      ]);
      prisma.withdrawalRequest.groupBy.mockResolvedValue([
        { currencyCode: 'UGX', _sum: { amount: D('90000') } },
      ]);
      prisma.user.groupBy.mockResolvedValue([
        { status: 'ACTIVE', _count: { _all: 42 } },
        { status: 'PENDING', _count: { _all: 3 } },
      ]);
    });

    it('adds up savings, accounts and cash with Admins per currency', async () => {
      const r = await service.savingsTotals({});

      // An inactive currency with no accounts is left out.
      expect(r.currencies.map((c) => c.currency)).toEqual(['UGX', 'USD']);
      expect(r.currencies[0]).toMatchObject({
        accounts: { ACTIVE: 40, FROZEN: 2, CLOSED: 0, total: 42 },
        balance: '12500000',
        balanceFormatted: '12,500,000',
        heldForWithdrawals: '90000',
        cashWithAdmins: '550000',
        cashWithAdminsFormatted: '550,000',
      });
      expect(r.currencies[1]).toMatchObject({
        balance: '310.50',
        heldForWithdrawals: '0.00',
        cashWithAdmins: '0.00',
      });
      expect(r.savers).toEqual({
        PENDING: 3,
        ACTIVE: 42,
        SUSPENDED: 0,
        DEACTIVATED: 0,
      });
      expect(r.asOf).toBeNull();
    });

    it('works out balances at the end of a past day', async () => {
      const r = await service.savingsTotals({ date: '2026-11-30' });
      const end = new Date('2026-11-30T21:00:00Z');

      expect(r.asOf).toBe('2026-11-30');
      expect(boundValues(prisma.$queryRaw.mock.calls[0])).toContain(
        '2026-11-30 21:00:00.000',
      );
      expect(cash.totals).toHaveBeenCalledWith({ to: end });
      expect(prisma.withdrawalRequest.groupBy).not.toHaveBeenCalled();
      expect(r.currencies[0].heldForWithdrawals).toBeNull();
    });

    it('refuses a date in the future', async () => {
      await expect(
        service.savingsTotals({ date: '2999-01-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('pendingApprovals', () => {
    beforeEach(() => {
      const oldest = new Date('2026-12-18T08:00:00Z');
      prisma.user.aggregate.mockResolvedValue(
        aggregate(2, 'createdAt', oldest),
      );
      prisma.withdrawalRequest.aggregate
        .mockResolvedValueOnce(aggregate(1, 'createdAt', oldest))
        .mockResolvedValueOnce(aggregate(0, 'reviewedAt'));
      prisma.ledgerEntry.aggregate
        .mockResolvedValueOnce(aggregate(4, 'createdAt', oldest))
        .mockResolvedValueOnce(aggregate(0, 'createdAt'));
      prisma.cashHandover.aggregate.mockResolvedValue(
        aggregate(1, 'handedOverAt', oldest),
      );
      prisma.agentDailySummary.aggregate.mockResolvedValue(
        aggregate(3, 'submittedAt', oldest),
      );
    });

    it('gives an Admin what they can act on', async () => {
      const r = await service.pendingApprovals(admin);
      expect(r.items.map((i) => i.kind)).toEqual([
        'saver_registrations',
        'withdrawals_to_approve',
        'withdrawals_to_pay',
      ]);
      expect(r.total).toBe(3);
      expect(r.items[2].oldest).toBeNull();
      expect(prisma.ledgerEntry.aggregate).not.toHaveBeenCalled();
    });

    it('gives the Super Admin everything waiting', async () => {
      const r = await service.pendingApprovals(superAdmin);
      expect(r.items).toHaveLength(7);
      expect(r.total).toBe(11);
      expect(r.items.find((i) => i.kind === 'collections_above_limit')).toEqual(
        {
          kind: 'collections_above_limit',
          count: 4,
          oldest: new Date('2026-12-18T08:00:00Z'),
        },
      );
    });
  });

  describe('activity', () => {
    it('totals collections and payouts per business day, every day listed', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([
          // 01:30 on the 2nd in Kampala, though still the 1st in UTC.
          {
            slot: slot('2026-12-01T22:30:00Z'),
            currency: 'UGX',
            status: 'APPROVED',
            n: 3n,
            total: D('150000'),
          },
          {
            slot: slot('2026-12-02T06:00:00Z'),
            currency: 'UGX',
            status: 'PENDING',
            n: 1n,
            total: D('2000000'),
          },
          {
            slot: slot('2026-12-01T09:00:00Z'),
            currency: 'USD',
            status: 'APPROVED',
            n: 1n,
            total: '20.5',
          },
        ])
        .mockResolvedValueOnce([
          {
            slot: slot('2026-12-03T10:00:00Z'),
            currency: 'UGX',
            n: 1n,
            total: D('100000'),
          },
        ]);

      const r = await service.activity(
        { from: '2026-12-01', to: '2026-12-03' },
        superAdmin,
      );

      expect(r.currencies.map((c) => c.currency)).toEqual(['UGX', 'USD']);
      const ugx = r.currencies[0];
      expect(ugx.days.map((d) => d.date)).toEqual([
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
      ]);
      expect(ugx.days[0]).toMatchObject({
        collectionsCount: 0,
        collections: '0',
      });
      expect(ugx.days[1]).toMatchObject({
        collectionsCount: 4,
        collections: '2150000',
        collectionsFormatted: '2,150,000',
        pendingCollections: '2000000',
        net: '2150000',
      });
      expect(ugx.days[2]).toMatchObject({
        withdrawalsCount: 1,
        withdrawals: '100000',
        net: '-100000',
        netFormatted: '-100,000',
      });
      expect(ugx.totals).toMatchObject({
        collectionsCount: 4,
        withdrawalsCount: 1,
        net: '2050000',
      });
      expect(r.currencies[1].days[0].collections).toBe('20.50');
      expect(r.agentId).toBeNull();
      // Local midnight to local midnight, written as UTC DATETIMEs.
      expect(boundValues(prisma.$queryRaw.mock.calls[0])).toEqual([
        '2026-11-30 21:00:00.000',
        '2026-12-03 21:00:00.000',
      ]);
    });

    it('limits an Admin to their own collections and payouts', async () => {
      const r = await service.activity(
        { from: '2026-12-01', to: '2026-12-01', agentId: 'admin-2' },
        admin,
      );
      expect(r.agentId).toBe('admin-1');
      for (const call of prisma.$queryRaw.mock.calls) {
        expect(boundValues(call)).toContain('admin-1');
        expect(boundValues(call)).not.toContain('admin-2');
      }
      expect(sqlText(prisma.$queryRaw.mock.calls[0])).toContain('c.agentId =');
      expect(sqlText(prisma.$queryRaw.mock.calls[1])).toContain(
        'w.paidOutById =',
      );
    });

    it('lists a currency asked for even with nothing in it', async () => {
      const r = await service.activity(
        { from: '2026-12-01', to: '2026-12-02', currencyCode: 'USD' },
        superAdmin,
      );
      expect(r.currencies).toHaveLength(1);
      expect(r.currencies[0].days).toHaveLength(2);
      expect(r.currencies[0].totals.collections).toBe('0.00');
    });
  });

  describe('agents', () => {
    it('lists every Admin with collections, savers served, payouts and cash in hand', async () => {
      prisma.collection.groupBy.mockImplementation(async (args: any) => {
        if (args.by.includes('saverId')) {
          return [
            { agentId: 'admin-1', currencyCode: 'UGX', saverId: 's1' },
            { agentId: 'admin-1', currencyCode: 'UGX', saverId: 's2' },
            { agentId: 'super-1', currencyCode: 'UGX', saverId: 's1' },
          ];
        }
        if (args.where.ledgerEntry.is.status === 'PENDING') {
          return [
            {
              agentId: 'admin-1',
              currencyCode: 'UGX',
              _sum: { amount: D('70000') },
            },
          ];
        }
        return [
          {
            agentId: 'admin-1',
            currencyCode: 'UGX',
            _sum: { amount: D('250000') },
            _count: { _all: 5 },
          },
          {
            agentId: 'super-1',
            currencyCode: 'UGX',
            _sum: { amount: D('10000') },
            _count: { _all: 1 },
          },
        ];
      });
      prisma.withdrawalRequest.groupBy.mockResolvedValue([
        {
          paidOutById: 'admin-1',
          currencyCode: 'UGX',
          _sum: { amount: D('30000') },
          _count: { _all: 1 },
        },
      ]);
      cash.totals.mockResolvedValue([totals('admin-1', 'UGX', '220000')]);
      prisma.user.findMany
        .mockResolvedValueOnce([
          {
            id: 'admin-3',
            fullName: 'Zed Okello',
            username: 'zed',
            role: 'ADMIN',
            status: 'ACTIVE',
          },
          {
            id: 'admin-1',
            fullName: 'Grace Achieng',
            username: 'grace.a',
            role: 'ADMIN',
            status: 'ACTIVE',
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'super-1',
            fullName: 'Boss Mukasa',
            username: 'boss',
            role: 'SUPER_ADMIN',
            status: 'ACTIVE',
          },
        ]);

      const r = await service.agents({ from: '2026-12-01', to: '2026-12-21' });

      expect(r.agents.map((a) => a.agent.fullName)).toEqual([
        'Boss Mukasa',
        'Grace Achieng',
        'Zed Okello',
      ]);
      expect(r.agents[1].currencies).toEqual([
        expect.objectContaining({
          currency: 'UGX',
          collectionsCount: 5,
          collections: '250000',
          pendingCollections: '70000',
          saversServed: 2,
          withdrawalsPaidCount: 1,
          withdrawalsPaid: '30000',
          cashInHand: '220000',
          cashInHandFormatted: '220,000',
        }),
      ]);
      expect(r.agents[2].currencies).toEqual([]);
      expect(r.totals).toEqual([
        expect.objectContaining({
          currency: 'UGX',
          collectionsCount: 6,
          collections: '260000',
        }),
      ]);
      expect(r.totals[0]).not.toHaveProperty('saversServed');
      // Only collections that weren't rejected count.
      expect(
        prisma.collection.groupBy.mock.calls[0][0].where.ledgerEntry,
      ).toEqual({ is: { status: { not: 'REJECTED' } } });
    });
  });

  describe('reconciliation', () => {
    const summary = (overrides: object) => ({
      id: 's',
      agentId: 'admin-1',
      businessDate: new Date('2026-12-01T00:00:00Z'),
      currencyCode: 'UGX',
      expectedAmount: D('100000'),
      declaredAmount: D('100000'),
      difference: D('0'),
      status: 'RECONCILED',
      agentNote: null,
      note: null,
      submittedAt: null,
      reviewedAt: null,
      ...overrides,
    });

    beforeEach(() => {
      prisma.agentDailySummary.findMany.mockResolvedValue([
        summary({ id: 's1' }),
        summary({
          id: 's2',
          businessDate: new Date('2026-12-02T00:00:00Z'),
          declaredAmount: D('95000'),
          difference: D('-5000'),
          status: 'SUBMITTED',
          agentNote: 'Gave wrong change',
        }),
        summary({
          id: 's3',
          businessDate: new Date('2026-12-03T00:00:00Z'),
          declaredAmount: D('101000'),
          difference: D('1000'),
          status: 'FLAGGED',
        }),
      ]);
      prisma.cashHandover.findMany.mockResolvedValue([
        {
          id: 'h1',
          agentId: 'admin-1',
          currencyCode: 'UGX',
          amount: D('500000'),
          method: 'BANK',
          reference: 'DS-1',
          note: 'Slip does not match',
          handedOverAt: new Date('2026-12-02T12:00:00Z'),
          reviewedAt: new Date('2026-12-03T12:00:00Z'),
        },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'admin-1', fullName: 'Grace Achieng' },
      ]);
    });

    it('totals shortages and overages, and lists the days that need attention', async () => {
      const r = await service.reconciliation(
        { from: '2026-12-01', to: '2026-12-03' },
        superAdmin,
      );

      expect(r.totals).toEqual([
        expect.objectContaining({
          agent: { id: 'admin-1', fullName: 'Grace Achieng' },
          currency: 'UGX',
          daysDeclared: 3,
          daysShort: 1,
          shortage: '5000',
          daysOver: 1,
          overage: '1000',
          net: '-4000',
          awaitingReview: 1,
          flagged: 1,
          reconciled: 1,
        }),
      ]);
      expect(r.days.map((d) => d.summaryId)).toEqual(['s2', 's3']);
      expect(r.days[0]).toMatchObject({
        date: '2026-12-02',
        difference: '-5000',
        differenceFormatted: '-5,000',
        agentNote: 'Gave wrong change',
      });
      expect(r.flaggedHandovers[0]).toMatchObject({
        amountFormatted: '500,000',
        agent: { fullName: 'Grace Achieng' },
      });
      expect(
        prisma.agentDailySummary.findMany.mock.calls[0][0].where.businessDate,
      ).toEqual({
        gte: new Date('2026-12-01T00:00:00Z'),
        lte: new Date('2026-12-03T00:00:00Z'),
      });
    });

    it('gives an Admin their own days only', async () => {
      await service.reconciliation(
        { from: '2026-12-01', to: '2026-12-03', agentId: 'admin-2' },
        admin,
      );
      expect(
        prisma.agentDailySummary.findMany.mock.calls[0][0].where.agentId,
      ).toBe('admin-1');
      expect(prisma.cashHandover.findMany.mock.calls[0][0].where.agentId).toBe(
        'admin-1',
      );
    });
  });

  describe('collectionMap', () => {
    const point = (id: string) => ({
      id,
      amount: D('50000'),
      currencyCode: 'UGX',
      collectedAt: new Date('2026-12-20T09:00:00Z'),
      latitude: D('0.347596'),
      longitude: D('32.582520'),
      saver: {
        id: 'saver-1',
        fullName: 'Nakato Sarah',
        saverProfile: { customerNumber: 'LW-000123', area: 'Kawempe' },
      },
      agent: { id: 'admin-1', fullName: 'Grace Achieng' },
      ledgerEntry: { receiptNumber: `RC-${id}`, status: 'APPROVED' },
    });

    it('returns points with coordinates as numbers, and says when there are more', async () => {
      prisma.collection.findMany.mockResolvedValue([
        point('c1'),
        point('c2'),
        point('c3'),
      ]);
      const r = await service.collectionMap(
        { from: '2026-12-01', to: '2026-12-21', limit: 2 },
        superAdmin,
      );
      expect(r.truncated).toBe(true);
      expect(r.points).toHaveLength(2);
      expect(r.points[0]).toMatchObject({
        receiptNumber: 'RC-c1',
        amountFormatted: '50,000',
        latitude: 0.347596,
        longitude: 32.58252,
        saver: { customerNumber: 'LW-000123', area: 'Kawempe' },
      });
      expect(prisma.collection.findMany.mock.calls[0][0].take).toBe(3);
    });

    it('keeps an Admin to their own collections', async () => {
      prisma.collection.findMany.mockResolvedValue([]);
      const r = await service.collectionMap(
        { from: '2026-12-01', to: '2026-12-21', limit: 10, agentId: 'admin-2' },
        admin,
      );
      expect(r.truncated).toBe(false);
      expect(prisma.collection.findMany.mock.calls[0][0].where.agentId).toBe(
        'admin-1',
      );
    });

    it('refuses more than 92 days at once', async () => {
      await expect(
        service.collectionMap(
          { from: '2026-01-01', to: '2026-12-01', limit: 10 },
          superAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
