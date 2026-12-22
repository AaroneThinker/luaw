import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { BankAccountsService } from './bank-accounts.service.js';
import { CashHandoversService } from './cash-handovers.service.js';
import { cashInHand, CashInHandService } from './cash-in-hand.service.js';
import { DayEndService, NOT_SUBMITTED } from './day-end.service.js';

const D = (v: string) => new Prisma.Decimal(v);
const admin: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: 'device-1',
};
const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};
const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

/** groupBy rows as Prisma returns them. */
const group = (
  agentId: string,
  currencyCode: string,
  amount: string | null,
) => ({
  agentId,
  currencyCode,
  _sum: { amount: amount === null ? null : D(amount) },
});

function makePrisma() {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    collection: { groupBy: vi.fn() },
    withdrawalRequest: { groupBy: vi.fn() },
    // Reversals of collections and payouts; none unless a test adds some.
    ledgerEntry: { findMany: vi.fn(async () => []) },
    cashHandover: {
      groupBy: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    currency: { findUnique: vi.fn(), findMany: vi.fn() },
    bankAccount: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    user: { findMany: vi.fn() },
    agentDailySummary: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
  } as any;
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  prisma.currency.findMany.mockResolvedValue([
    { code: 'UGX', decimalPlaces: 0 },
    { code: 'USD', decimalPlaces: 2 },
  ]);
  prisma.user.findMany.mockResolvedValue([
    { id: 'admin-1', fullName: 'Grace Admin' },
  ]);
  return prisma;
}

/** Collections and handovers totals as the three groupBy calls return them. */
function setTotals(
  prisma: any,
  t: {
    collected?: any[];
    handedOver?: any[];
    unconfirmed?: any[];
    paidOut?: any[];
  },
) {
  prisma.collection.groupBy.mockResolvedValue(t.collected ?? []);
  prisma.withdrawalRequest.groupBy.mockResolvedValue(
    (t.paidOut ?? []).map(({ agentId, ...g }: any) => ({
      paidOutById: agentId,
      ...g,
    })),
  );
  prisma.cashHandover.groupBy.mockImplementation(({ where }: any) =>
    Promise.resolve(
      where.status === 'SUBMITTED'
        ? (t.unconfirmed ?? [])
        : (t.handedOver ?? []),
    ),
  );
}

describe('CashInHandService', () => {
  const prisma = makePrisma();
  const service = new CashInHandService(prisma);
  beforeEach(() => vi.clearAllMocks());

  it('merges collections and handovers per Admin and currency', async () => {
    setTotals(prisma, {
      collected: [
        group('admin-1', 'UGX', '500000'),
        group('admin-2', 'UGX', '10000'),
      ],
      handedOver: [
        group('admin-1', 'UGX', '200000'),
        group('admin-3', 'USD', '5.5'),
      ],
      unconfirmed: [group('admin-1', 'UGX', '150000')],
    });
    const rows = await service.totals();
    const a1 = rows.find((r) => r.agentId === 'admin-1')!;
    expect(a1.collected.toString()).toBe('500000');
    expect(a1.handedOver.toString()).toBe('200000');
    expect(a1.awaitingConfirmation.toString()).toBe('150000');
    expect(rows.find((r) => r.agentId === 'admin-3')!.collected.isZero()).toBe(
      true,
    );
    expect(rows).toHaveLength(3);
  });

  it('leaves out rejected collections and flagged handovers', async () => {
    setTotals(prisma, {});
    await service.totals({
      agentId: 'admin-1',
      to: new Date('2026-12-21T21:00:00Z'),
    });
    expect(prisma.collection.groupBy.mock.calls[0][0].where).toMatchObject({
      agentId: 'admin-1',
      collectedAt: { lt: new Date('2026-12-21T21:00:00Z') },
      ledgerEntry: { is: { status: { not: 'REJECTED' } } },
    });
    const statuses = prisma.cashHandover.groupBy.mock.calls.map(
      (c: any) => c[0].where.status,
    );
    expect(statuses).toEqual([{ not: 'FLAGGED' }, 'SUBMITTED']);
  });

  it('heldBy is collected minus handed over, zero with no movements', async () => {
    setTotals(prisma, {
      collected: [group('admin-1', 'UGX', '300000')],
      handedOver: [group('admin-1', 'UGX', '120000')],
    });
    expect((await service.heldBy('admin-1', 'UGX')).toString()).toBe('180000');
    setTotals(prisma, {});
    expect((await service.heldBy('admin-1', 'UGX')).isZero()).toBe(true);
  });

  it('takes off cash the Admin paid out for withdrawals', async () => {
    setTotals(prisma, {
      collected: [group('admin-1', 'UGX', '300000')],
      handedOver: [group('admin-1', 'UGX', '120000')],
      paidOut: [group('admin-1', 'UGX', '50000')],
    });
    expect((await service.heldBy('admin-1', 'UGX')).toString()).toBe('130000');
    expect(
      prisma.withdrawalRequest.groupBy.mock.calls[0][0].where,
    ).toMatchObject({
      paidOutById: 'admin-1',
      status: 'PAID',
      fromCashInHand: true,
    });
  });

  it("counts reversals of the Admin's collections and cash payouts", async () => {
    setTotals(prisma, {
      collected: [group('admin-1', 'UGX', '300000')],
      paidOut: [group('admin-1', 'UGX', '50000')],
    });
    prisma.ledgerEntry.findMany.mockResolvedValueOnce([
      // A collection entered twice: the cash was never there.
      {
        amount: D('40000'),
        reverses: {
          collection: { agentId: 'admin-1', currencyCode: 'UGX' },
          withdrawalRequest: null,
        },
      },
      // A payout recorded but not made: the cash is still with them.
      {
        amount: D('10000'),
        reverses: {
          collection: null,
          withdrawalRequest: {
            paidOutById: 'admin-1',
            currencyCode: 'UGX',
            fromCashInHand: true,
          },
        },
      },
    ]);
    const [t] = await service.totals({ agentId: 'admin-1' });
    expect(t.collectionsReversed.toString()).toBe('40000');
    expect(t.payoutsReversed.toString()).toBe('10000');
    // 300,000 - 40,000 - 50,000 + 10,000
    expect(cashInHand(t).toString()).toBe('220000');
    // Counted on the day the reversal took effect.
    expect(prisma.ledgerEntry.findMany.mock.calls[0][0].where).toMatchObject({
      type: 'REVERSAL',
      status: 'APPROVED',
    });
  });

  it('gives an Admin only their own cash in hand, with commas', async () => {
    setTotals(prisma, {
      collected: [group('admin-1', 'UGX', '1250000')],
      handedOver: [group('admin-1', 'UGX', '250000')],
    });
    const rows = await service.overview(admin, 'someone-else');
    expect(prisma.collection.groupBy.mock.calls[0][0].where.agentId).toBe(
      'admin-1',
    );
    expect(rows).toEqual([
      expect.objectContaining({
        agent: { id: 'admin-1', fullName: 'Grace Admin' },
        currency: 'UGX',
        cashInHand: '1000000',
        cashInHandFormatted: '1,000,000',
        collectedFormatted: '1,250,000',
      }),
    ]);
  });

  it('lets the Super Admin see every Admin or pick one', async () => {
    setTotals(prisma, {});
    await service.overview(superAdmin);
    expect(
      prisma.collection.groupBy.mock.calls[0][0].where.agentId,
    ).toBeUndefined();
    await service.overview(superAdmin, 'admin-2');
    expect(prisma.collection.groupBy.mock.calls[1][0].where.agentId).toBe(
      'admin-2',
    );
  });
});

describe('CashHandoversService', () => {
  const prisma = makePrisma();
  const audit = { record: vi.fn() } as any;
  const devices = { assertUsable: vi.fn() } as any;
  const notifications = { notify: vi.fn() } as any;
  const service = new CashHandoversService(
    prisma,
    new CashInHandService(prisma),
    audit,
    devices,
    notifications,
  );

  const request = (overrides: object = {}) => ({
    idempotencyKey: '0b6f7c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b',
    currencyCode: 'UGX',
    amount: '200000',
    method: 'CASH' as const,
    handedOverAt: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  });
  const saved = (overrides: object = {}) => ({
    id: 'h-1',
    idempotencyKey: '0b6f7c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b',
    status: 'SUBMITTED',
    agentId: 'admin-1',
    agent: { id: 'admin-1', fullName: 'Grace Admin' },
    currencyCode: 'UGX',
    amount: D('200000'),
    method: 'CASH',
    bankAccountId: null,
    bankAccount: null,
    reference: null,
    handedOverAt: new Date(),
    deviceId: 'device-1',
    latitude: null,
    longitude: null,
    reviewedAt: null,
    note: null,
    createdAt: new Date(),
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.cashHandover.findUnique.mockResolvedValue(null);
    prisma.currency.findUnique.mockResolvedValue({
      code: 'UGX',
      decimalPlaces: 0,
    });
    prisma.cashHandover.create.mockResolvedValue({ id: 'h-1' });
    prisma.cashHandover.findFirst.mockResolvedValue(saved());
    setTotals(prisma, { collected: [group('admin-1', 'UGX', '500000')] });
  });

  it('records a handover within the cash in hand', async () => {
    const view = await service.record(request(), admin);
    expect(devices.assertUsable).toHaveBeenCalledWith(
      'device-1',
      'admin-1',
      prisma,
    );
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.cashHandover.create.mock.calls[0][0].data).toMatchObject({
      agentId: 'admin-1',
      currencyCode: 'UGX',
      method: 'CASH',
      deviceId: 'device-1',
    });
    expect(audit.record.mock.calls[0][0]).toMatchObject({
      action: 'cash_handover.record',
      after: { heldBefore: '500000' },
    });
    expect(view).toMatchObject({
      amount: '200000',
      amountFormatted: '200,000',
    });
  });

  it('refuses more than the Admin holds, with commas in the message', async () => {
    await expect(
      service.record(request({ amount: '600000' }), admin),
    ).rejects.toThrow("You hold UGX 500,000; you can't hand over UGX 600,000");
    expect(prisma.cashHandover.create).not.toHaveBeenCalled();
  });

  it('refuses a time in the future', async () => {
    await expect(
      service.record(
        request({
          handedOverAt: new Date(Date.now() + 3_600_000).toISOString(),
        }),
        admin,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses decimals the currency does not have', async () => {
    await expect(
      service.record(request({ amount: '100.50' }), admin),
    ).rejects.toThrow('at most 0 decimals');
  });

  it('needs a bank account and slip number for a bank deposit', async () => {
    await expect(
      service.record(request({ method: 'BANK' }), admin),
    ).rejects.toThrow('needs bankAccountId');
  });

  it('refuses a bank account in another currency', async () => {
    prisma.bankAccount.findFirst.mockResolvedValue({ currencyCode: 'USD' });
    await expect(
      service.record(
        request({ method: 'BANK', bankAccountId: 'b-1', reference: 'DS-1' }),
        admin,
      ),
    ).rejects.toThrow('That bank account is for USD, not UGX');
  });

  it('refuses a bank account on a cash handover', async () => {
    await expect(
      service.record(request({ bankAccountId: 'b-1' }), admin),
    ).rejects.toThrow('A cash handover has no bank account');
  });

  it('returns the saved handover when the same request comes again', async () => {
    prisma.cashHandover.findUnique.mockResolvedValue(saved());
    const view = await service.record(request(), admin);
    expect(view.id).toBe('h-1');
    expect(prisma.cashHandover.create).not.toHaveBeenCalled();
  });

  it('refuses a reused key with different details', async () => {
    prisma.cashHandover.findUnique.mockResolvedValue(saved({ amount: D('1') }));
    await expect(service.record(request(), admin)).rejects.toThrow(
      ConflictException,
    );
  });

  it('returns the winner when two copies race', async () => {
    prisma.cashHandover.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(saved());
    prisma.cashHandover.create.mockRejectedValue(uniqueViolation());
    const view = await service.record(request(), admin);
    expect(view.id).toBe('h-1');
  });

  it('shows Admins only their own handovers', async () => {
    prisma.cashHandover.findMany.mockResolvedValue([]);
    await service.list({ limit: 20, agentId: 'admin-2' } as any, admin);
    expect(prisma.cashHandover.findMany.mock.calls[0][0].where.agentId).toBe(
      'admin-1',
    );
  });

  it('flags a handover and tells the Admin', async () => {
    prisma.cashHandover.findUnique.mockResolvedValue(saved());
    prisma.cashHandover.updateMany.mockResolvedValue({ count: 1 });
    await service.flag('h-1', 'Slip does not match', superAdmin);
    expect(prisma.cashHandover.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'h-1', status: { in: ['SUBMITTED'] } },
      data: {
        status: 'FLAGGED',
        note: 'Slip does not match',
        reviewedById: 'super-1',
      },
    });
    expect(notifications.notify.mock.calls[0][0]).toMatchObject({
      userId: 'admin-1',
      type: 'cash_handover_flagged',
      body: 'Your handover of UGX 200,000 was flagged: Slip does not match',
    });
  });

  it("can't confirm a handover twice", async () => {
    prisma.cashHandover.findUnique.mockResolvedValue(
      saved({ status: 'CONFIRMED' }),
    );
    prisma.cashHandover.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.confirm('h-1', undefined, superAdmin)).rejects.toThrow(
      'This handover is CONFIRMED',
    );
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('DayEndService', () => {
  const prisma = makePrisma();
  const audit = { record: vi.fn() } as any;
  const notifications = { notify: vi.fn() } as any;
  const config = { get: (_key: string, fallback: string) => fallback } as any;
  const service = new DayEndService(
    prisma,
    new CashInHandService(prisma),
    audit,
    notifications,
    config,
  );
  const summary = (overrides: object = {}) => ({
    id: 's-1',
    agentId: 'admin-1',
    businessDate: new Date('2026-12-20T00:00:00Z'),
    currencyCode: 'UGX',
    expectedAmount: D('300000'),
    declaredAmount: D('298000'),
    difference: D('-2000'),
    status: 'SUBMITTED',
    agentNote: 'change given',
    submittedAt: new Date(),
    note: null,
    reviewedAt: null,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.agentDailySummary.findUnique.mockResolvedValue(null);
    prisma.agentDailySummary.findMany.mockResolvedValue([]);
    setTotals(prisma, {
      collected: [group('admin-1', 'UGX', '500000')],
      handedOver: [group('admin-1', 'UGX', '200000')],
    });
  });

  it('keeps what was declared against what the records expect', async () => {
    await service.submit(
      {
        date: '2026-12-20',
        declared: [{ currencyCode: 'UGX', amount: '298000' }],
        note: 'change given',
      },
      admin,
    );
    // Closing cash is counted up to the end of the day in Kampala (UTC+3).
    expect(
      prisma.collection.groupBy.mock.calls[0][0].where.collectedAt,
    ).toEqual({
      lt: new Date('2026-12-20T21:00:00.000Z'),
    });
    const args = prisma.agentDailySummary.upsert.mock.calls[0][0];
    expect(args.where.agentId_businessDate_currencyCode).toEqual({
      agentId: 'admin-1',
      businessDate: new Date('2026-12-20T00:00:00.000Z'),
      currencyCode: 'UGX',
    });
    expect(args.create.expectedAmount.toString()).toBe('300000');
    expect(args.create.difference.toString()).toBe('-2000');
    expect(args.update).toMatchObject({
      status: 'SUBMITTED',
      agentNote: 'change given',
      reviewedById: null,
    });
    expect(audit.record.mock.calls[0][0].action).toBe('day_end.submit');
  });

  it('refuses the same currency twice', async () => {
    await expect(
      service.submit(
        {
          date: '2026-12-20',
          declared: [
            { currencyCode: 'UGX', amount: '1' },
            { currencyCode: 'UGX', amount: '2' },
          ],
        },
        admin,
      ),
    ).rejects.toThrow('Declare each currency once');
  });

  it('refuses a day that has not started', async () => {
    await expect(
      service.submit(
        {
          date: '2099-01-01',
          declared: [{ currencyCode: 'UGX', amount: '0' }],
        },
        admin,
      ),
    ).rejects.toThrow("hasn't started");
  });

  it("can't change a reconciled day", async () => {
    prisma.agentDailySummary.findUnique.mockResolvedValue({
      status: 'RECONCILED',
    });
    await expect(
      service.submit(
        {
          date: '2026-12-20',
          declared: [{ currencyCode: 'UGX', amount: '0' }],
        },
        admin,
      ),
    ).rejects.toThrow(ConflictException);
    expect(prisma.agentDailySummary.upsert).not.toHaveBeenCalled();
  });

  it('lists an Admin who holds cash but has not declared', async () => {
    const result = await service.view({ date: '2026-12-20' }, superAdmin);
    expect(result.rows).toEqual([
      expect.objectContaining({
        summaryId: null,
        status: NOT_SUBMITTED,
        expected: '300000',
        expectedFormatted: '300,000',
        declared: null,
        difference: null,
      }),
    ]);
  });

  it('shows the difference and whether the records moved since', async () => {
    prisma.agentDailySummary.findMany.mockResolvedValue([
      summary({ expectedAmount: D('290000') }),
    ]);
    const { rows } = await service.view({ date: '2026-12-20' }, admin);
    expect(rows[0]).toMatchObject({
      summaryId: 's-1',
      status: 'SUBMITTED',
      declaredFormatted: '298,000',
      difference: '-2000',
      differenceFormatted: '-2,000',
      changedSinceSubmitted: true,
    });
  });

  it('reconciles a submitted day', async () => {
    prisma.agentDailySummary.findUnique.mockResolvedValue(summary());
    prisma.agentDailySummary.updateMany.mockResolvedValue({ count: 1 });
    await service.reconcile('s-1', undefined, superAdmin);
    expect(prisma.agentDailySummary.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 's-1', status: { in: ['SUBMITTED', 'FLAGGED'] } },
      data: { status: 'RECONCILED', reviewedById: 'super-1' },
    });
  });

  it('flags a day and tells the Admin', async () => {
    prisma.agentDailySummary.findUnique.mockResolvedValue(summary());
    prisma.agentDailySummary.updateMany.mockResolvedValue({ count: 1 });
    await service.flag('s-1', 'Recount please', superAdmin);
    expect(notifications.notify.mock.calls[0][0]).toMatchObject({
      userId: 'admin-1',
      type: 'day_end_flagged',
      body: 'Your UGX cash for 2026-12-20 was flagged: Recount please',
    });
  });
});

describe('BankAccountsService', () => {
  const prisma = makePrisma();
  const audit = { record: vi.fn() } as any;
  const service = new BankAccountsService(prisma, audit);
  beforeEach(() => vi.clearAllMocks());

  it('shows Admins only active accounts', async () => {
    prisma.bankAccount.findMany.mockResolvedValue([]);
    await service.list(admin);
    expect(prisma.bankAccount.findMany.mock.calls[0][0].where).toMatchObject({
      isActive: true,
    });
    await service.list(superAdmin);
    expect(
      prisma.bankAccount.findMany.mock.calls[1][0].where.isActive,
    ).toBeUndefined();
  });

  it('refuses a duplicate account number', async () => {
    prisma.currency.findUnique.mockResolvedValue({ isActive: true });
    prisma.bankAccount.create.mockRejectedValue(uniqueViolation());
    await expect(
      service.create(
        {
          currencyCode: 'UGX',
          bankName: 'Stanbic',
          accountName: 'LUAW',
          accountNumber: '1234',
        },
        superAdmin,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('refuses an unknown currency', async () => {
    prisma.currency.findUnique.mockResolvedValue(null);
    await expect(
      service.create(
        {
          currencyCode: 'XXX',
          bankName: 'Stanbic',
          accountName: 'LUAW',
          accountNumber: '1234',
        },
        superAdmin,
      ),
    ).rejects.toThrow('Unknown currency XXX');
  });
});
