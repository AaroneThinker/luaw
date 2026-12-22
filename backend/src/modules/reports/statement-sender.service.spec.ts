import { Prisma } from '../../generated/prisma/client.js';
import {
  dueMonth,
  shortMonth,
  STATEMENT_BATCH,
  StatementSender,
} from './statement-sender.service.js';

const TZ = 'Africa/Kampala'; // UTC+3, no daylight saving
const config = {
  get: (key: string, fallback: string) =>
    key === 'BUSINESS_TIMEZONE' ? TZ : fallback,
} as any;
const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('dueMonth', () => {
  it('is last month from 08:00 on the 1st, local time', () => {
    // 07:59 and 08:00 in Kampala on 1 Dec are 04:59 and 05:00 UTC.
    expect(dueMonth(new Date('2026-12-01T04:59:00Z'), TZ)).toBeNull();
    expect(dueMonth(new Date('2026-12-01T05:00:00Z'), TZ)).toBe('2026-11');
    expect(dueMonth(new Date('2026-12-05T12:00:00Z'), TZ)).toBe('2026-11');
  });

  it('crosses the year', () => {
    expect(dueMonth(new Date('2027-01-01T06:00:00Z'), TZ)).toBe('2026-12');
  });

  it('stops catching up after 7 days', () => {
    expect(dueMonth(new Date('2026-12-08T04:59:00Z'), TZ)).toBe('2026-11');
    expect(dueMonth(new Date('2026-12-08T05:00:00Z'), TZ)).toBeNull();
    expect(dueMonth(new Date('2026-12-20T05:00:00Z'), TZ)).toBeNull();
  });

  it('uses the local date, not UTC', () => {
    // 30 Nov 22:00 UTC is already 1 Dec 01:00 in Kampala, before 08:00.
    expect(dueMonth(new Date('2026-11-30T22:00:00Z'), TZ)).toBeNull();
  });
});

it('writes months short', () => {
  expect(shortMonth('2026-11')).toBe('Nov 2026');
});

describe('StatementSender', () => {
  const sendAt = new Date('2026-12-01T06:00:00Z');
  const prisma = {
    $transaction: vi.fn(),
    account: { findMany: vi.fn() },
    statementSend: { create: vi.fn() },
  } as any;
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const statements = { build: vi.fn() } as any;
  const notifications = { notify: vi.fn() } as any;
  let sender: StatementSender;

  const statement = (accountId: string) => ({
    saver: { id: `saver-of-${accountId}` },
    account: { id: accountId, accountNumber: 'UGX-000000001', currency: 'UGX' },
    openingBalanceFormatted: '200,000',
    moneyInFormatted: '150,000',
    moneyOutFormatted: '50,000',
    closingBalance: '300000',
    closingBalanceFormatted: '300,000',
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // A new sender each time: it remembers a month it finished.
    sender = new StatementSender(prisma, statements, notifications, config);
    prisma.account.findMany.mockResolvedValue([{ id: 'acc-1' }]);
    statements.build.mockImplementation(async (id: string) => statement(id));
  });

  it("sends last month's statement as an SMS summary and app notice", async () => {
    expect(await sender.sendDue(sendAt)).toBe(1);
    const where = prisma.account.findMany.mock.calls[0][0].where;
    expect(where).toEqual({
      status: 'ACTIVE',
      // Opened before November ended (local midnight, 21:00 UTC).
      createdAt: { lt: new Date('2026-11-30T21:00:00Z') },
      owner: { role: 'SAVER', status: 'ACTIVE' },
      statementSends: { none: { month: '2026-11' } },
    });
    expect(statements.build).toHaveBeenCalledWith('acc-1', '2026-11');
    expect(prisma.statementSend.create).toHaveBeenCalledWith({
      data: { accountId: 'acc-1', month: '2026-11', closingBalance: '300000' },
    });
    expect(notifications.notify).toHaveBeenCalledWith(
      {
        userId: 'saver-of-acc-1',
        type: 'monthly_statement',
        title: 'Your Nov 2026 statement',
        body: 'Nov 2026 statement, UGX-000000001: opening UGX 200,000, in UGX 150,000, out UGX 50,000, closing UGX 300,000. Full statement in the app.',
        data: { accountId: 'acc-1', month: '2026-11' },
        sms: true,
      },
      prisma,
    );
  });

  it('does nothing before the send time', async () => {
    expect(await sender.sendDue(new Date('2026-12-01T04:00:00Z'))).toBe(0);
    expect(prisma.account.findMany).not.toHaveBeenCalled();
  });

  it('works through full batches until none are left', async () => {
    const batch = (n: number, from = 0) =>
      Array.from({ length: n }, (_, i) => ({ id: `acc-${from + i}` }));
    prisma.account.findMany
      .mockResolvedValueOnce(batch(STATEMENT_BATCH))
      .mockResolvedValueOnce(batch(3, STATEMENT_BATCH));
    expect(await sender.sendDue(sendAt)).toBe(STATEMENT_BATCH + 3);
    expect(prisma.account.findMany).toHaveBeenCalledTimes(2);
  });

  it("doesn't count one another server sent first", async () => {
    prisma.statementSend.create.mockRejectedValueOnce(uniqueViolation());
    expect(await sender.sendDue(sendAt)).toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('skips an account that fails and carries on, trying it again later', async () => {
    prisma.account.findMany
      .mockResolvedValueOnce([{ id: 'acc-bad' }, { id: 'acc-2' }])
      .mockResolvedValue([{ id: 'acc-bad' }]);
    statements.build.mockImplementation(async (id: string) => {
      if (id === 'acc-bad') throw new Error('boom');
      return statement(id);
    });
    expect(await sender.sendDue(sendAt)).toBe(1);
    // Not marked done: the next round looks again.
    await sender.sendDue(sendAt);
    expect(statements.build).toHaveBeenLastCalledWith('acc-bad', '2026-11');
    expect(prisma.account.findMany.mock.calls[1][0].where.id).toBeUndefined();
  });

  it("stops looking once the month's statements are all out", async () => {
    await sender.sendDue(sendAt);
    await sender.sendDue(new Date('2026-12-01T06:15:00Z'));
    expect(prisma.account.findMany).toHaveBeenCalledTimes(1);
  });
});
