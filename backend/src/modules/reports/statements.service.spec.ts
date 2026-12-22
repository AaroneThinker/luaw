import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { StatementsService } from './statements.service.js';

const D = (v: string) => new Prisma.Decimal(v);
const config = {
  get: (key: string, fallback: string) =>
    key === 'ORGANISATION_NAME' ? 'Kawempe Savers' : fallback,
} as any;

const account = (overrides: object = {}) => ({
  id: 'acc-1',
  accountNumber: 'UGX/000123',
  ownerId: 'saver-1',
  currencyCode: 'UGX',
  status: 'ACTIVE',
  currency: { code: 'UGX', name: 'Uganda Shilling', decimalPlaces: 0 },
  owner: {
    id: 'saver-1',
    fullName: 'Nakato Sarah',
    phone: '+256700000001',
    saverProfile: { customerNumber: 'LW-000123' },
  },
  ...overrides,
});

describe('StatementsService', () => {
  const prisma = {
    account: { findFirst: vi.fn() },
    ledgerEntry: { groupBy: vi.fn(), findMany: vi.fn() },
  } as any;
  const service = new StatementsService(prisma, config);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.account.findFirst.mockResolvedValue(account());
    prisma.ledgerEntry.groupBy.mockResolvedValue([
      { direction: 'CREDIT', _sum: { amount: D('1000000') } },
      { direction: 'DEBIT', _sum: { amount: D('200000') } },
    ]);
    prisma.ledgerEntry.findMany.mockResolvedValue([
      {
        type: 'COLLECTION',
        direction: 'CREDIT',
        amount: D('50000'),
        receiptNumber: 'RC-20261103-AAAAAA',
        // Stored while it waited for approval; the statement says it plainly.
        description:
          'Cash collection, waiting for approval (above the daily limit)',
        reason: null,
        // 23:30 UTC on the 2nd is 02:30 on the 3rd in Kampala.
        occurredAt: new Date('2026-11-02T23:30:00Z'),
      },
      {
        type: 'WITHDRAWAL',
        direction: 'DEBIT',
        amount: D('300000'),
        receiptNumber: 'WD-20261110-BBBBBB',
        description: 'Withdrawal paid in cash',
        reason: null,
        occurredAt: new Date('2026-11-10T09:00:00Z'),
      },
      {
        type: 'REVERSAL',
        direction: 'DEBIT',
        amount: D('5000'),
        receiptNumber: 'RV-20261111-CCCCCC',
        description: 'Reversal of RC-20261103-AAAAAA',
        reason: 'Entered twice',
        occurredAt: new Date('2026-11-11T09:00:00Z'),
      },
    ]);
  });

  it('runs the balance from the opening balance through the month', async () => {
    const s = await service.build('acc-1', '2026-11');

    expect(s.organisation).toBe('Kawempe Savers');
    expect(s).toMatchObject({
      month: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      partial: false,
      openingBalance: '800000',
      openingBalanceFormatted: '800,000',
      moneyIn: '50000',
      moneyOut: '305000',
      closingBalance: '545000',
      closingBalanceFormatted: '545,000',
      saver: { fullName: 'Nakato Sarah', customerNumber: 'LW-000123' },
      account: { accountNumber: 'UGX/000123', currency: 'UGX' },
    });
    expect(s.lines.map((l) => l.balanceFormatted)).toEqual([
      '850,000',
      '550,000',
      '545,000',
    ]);
    expect(s.lines[0]).toMatchObject({
      date: '2026-11-03',
      time: '02:30',
      description: 'Cash collection',
      moneyIn: '50000',
      moneyOut: null,
    });
    expect(s.lines[1]).toMatchObject({
      moneyIn: null,
      moneyOutFormatted: '300,000',
    });
    expect(s.lines[2].description).toBe('Reversal: Entered twice');
  });

  it('counts approved entries only, from local midnight to local midnight', async () => {
    await service.build('acc-1', '2026-11');

    const opening = prisma.ledgerEntry.groupBy.mock.calls[0][0].where;
    const month = prisma.ledgerEntry.findMany.mock.calls[0][0].where;
    // Kampala is UTC+3: 1 November starts at 21:00 UTC on 31 October.
    expect(opening).toEqual({
      accountId: 'acc-1',
      status: 'APPROVED',
      occurredAt: { lt: new Date('2026-10-31T21:00:00Z') },
    });
    expect(month).toEqual({
      accountId: 'acc-1',
      status: 'APPROVED',
      occurredAt: {
        gte: new Date('2026-10-31T21:00:00Z'),
        lt: new Date('2026-11-30T21:00:00Z'),
      },
    });
  });

  it("only finds a saver's own account when asked for their own", async () => {
    prisma.account.findFirst.mockResolvedValue(null);
    await expect(
      service.build('acc-1', '2026-11', 'someone-else'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.account.findFirst.mock.calls[0][0].where).toEqual({
      id: 'acc-1',
      ownerId: 'someone-else',
    });
  });

  it('refuses a month that has not started', async () => {
    await expect(service.build('acc-1', '2999-01')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.account.findFirst).not.toHaveBeenCalled();
  });

  it('defaults to this month and marks it as not over', async () => {
    const s = await service.build('acc-1', undefined);
    expect(s.partial).toBe(true);
    expect(s.month).toMatch(/^\d{4}-\d{2}$/);
  });

  it('starts a new account at zero', async () => {
    prisma.ledgerEntry.groupBy.mockResolvedValue([]);
    prisma.ledgerEntry.findMany.mockResolvedValue([]);
    const s = await service.build('acc-1', '2026-11');
    expect(s.openingBalance).toBe('0');
    expect(s.closingBalance).toBe('0');
    expect(s.lines).toEqual([]);
  });

  it('uses the currency decimals', async () => {
    prisma.account.findFirst.mockResolvedValue(
      account({
        currencyCode: 'USD',
        currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
      }),
    );
    prisma.ledgerEntry.groupBy.mockResolvedValue([
      { direction: 'CREDIT', _sum: { amount: D('1234.5') } },
    ]);
    prisma.ledgerEntry.findMany.mockResolvedValue([]);
    const s = await service.build('acc-1', '2026-11');
    expect(s.openingBalance).toBe('1234.50');
    expect(s.openingBalanceFormatted).toBe('1,234.50');
  });

  it('draws a PDF with a safe file name', async () => {
    const { file, filename } = await service.pdf('acc-1', '2026-11');
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
    expect(filename).toBe('statement-UGX-000123-2026-11.pdf');
  }, 15_000); // the first PDF loads its fonts

  it('draws a PDF for a month with no entries', async () => {
    prisma.ledgerEntry.findMany.mockResolvedValue([]);
    const { file } = await service.pdf('acc-1', '2026-11');
    expect(file.length).toBeGreaterThan(1000);
  }, 15_000); // the first PDF loads its fonts
});
