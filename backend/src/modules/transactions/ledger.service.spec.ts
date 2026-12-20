import { Prisma } from '../../generated/prisma/client.js';
import { LedgerService } from './ledger.service.js';

describe('LedgerService', () => {
  const groupBy = vi.fn();
  const prisma = { ledgerEntry: { groupBy } } as any;
  const ledger = new LedgerService(prisma);

  beforeEach(() => groupBy.mockReset());

  it('computes balance as approved credits minus approved debits', async () => {
    groupBy.mockResolvedValue([
      {
        accountId: 'a1',
        direction: 'CREDIT',
        _sum: { amount: new Prisma.Decimal('350000') },
      },
      {
        accountId: 'a1',
        direction: 'DEBIT',
        _sum: { amount: new Prisma.Decimal('50000') },
      },
      {
        accountId: 'a2',
        direction: 'CREDIT',
        _sum: { amount: new Prisma.Decimal('10.25') },
      },
    ]);

    const balances = await ledger.balances(['a1', 'a2', 'a3']);

    expect(balances.get('a1')?.toString()).toBe('300000');
    expect(balances.get('a2')?.toString()).toBe('10.25');
    expect(balances.get('a3')?.toString()).toBe('0');
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountId: { in: ['a1', 'a2', 'a3'] }, status: 'APPROVED' },
      }),
    );
  });

  it('makes receipt numbers with the date and an unambiguous suffix', () => {
    const n = LedgerService.receiptNumber(
      'RC',
      new Date('2026-12-20T10:00:00Z'),
    );
    expect(n).toMatch(/^RC-20261220-[A-HJ-NP-Z2-9]{6}$/);
  });
});
