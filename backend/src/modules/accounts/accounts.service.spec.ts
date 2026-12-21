import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { AccountsService } from './accounts.service.js';

describe('AccountsService.history', () => {
  const prisma = {
    account: { findFirst: vi.fn() },
    ledgerEntry: { findMany: vi.fn() },
  } as any;
  const service = new AccountsService(prisma, {} as any);

  beforeEach(() => vi.clearAllMocks());

  it("looks the account up by id AND owner, so a saver can't read someone else's", async () => {
    prisma.account.findFirst.mockResolvedValue(null);
    await expect(
      service.history('saver-1', 'acc-of-saver-2', undefined, 20),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.account.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'acc-of-saver-2', ownerId: 'saver-1' },
      }),
    );
    expect(prisma.ledgerEntry.findMany).not.toHaveBeenCalled();
  });

  it('pages newest first and formats amounts for the currency', async () => {
    prisma.account.findFirst.mockResolvedValue({
      id: 'acc-1',
      currencyCode: 'UGX',
      currency: { decimalPlaces: 0 },
    });
    prisma.ledgerEntry.findMany.mockResolvedValue([
      { id: 'e3', amount: new Prisma.Decimal('50000') },
      { id: 'e2', amount: new Prisma.Decimal('20000') },
      { id: 'e1', amount: new Prisma.Decimal('10000') },
    ]);

    const page = await service.history('saver-1', 'acc-1', undefined, 2);

    expect(page.items.map((i) => i.amount)).toEqual(['50000', '20000']);
    expect(page.items.map((i) => i.amountFormatted)).toEqual([
      '50,000',
      '20,000',
    ]);
    expect(page.nextCursor).toBe('e2');
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 3,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });
});

describe('AccountsService.forOwner', () => {
  it('shows the balance and what can still be withdrawn, with commas', async () => {
    const prisma = {
      account: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'acc-1',
            accountNumber: 'UGX-000000001',
            currencyCode: 'UGX',
            status: 'ACTIVE',
            currency: { decimalPlaces: 0 },
          },
        ]),
      },
    } as any;
    const ledger = {
      balances: vi
        .fn()
        .mockResolvedValue(new Map([['acc-1', new Prisma.Decimal('350000')]])),
      heldForWithdrawals: vi
        .fn()
        .mockResolvedValue(new Map([['acc-1', new Prisma.Decimal('100000')]])),
    } as any;
    const [a] = await new AccountsService(prisma, ledger).forOwner('saver-1');
    expect(a).toMatchObject({
      balance: '350000',
      balanceFormatted: '350,000',
      available: '250000',
      availableFormatted: '250,000',
    });
  });
});
