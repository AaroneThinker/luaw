import { Prisma } from '../../generated/prisma/client.js';
import { LedgerService } from './ledger.service.js';

describe('LedgerService', () => {
  const groupBy = vi.fn();
  const heldGroupBy = vi.fn();
  const prisma = {
    ledgerEntry: { groupBy },
    withdrawalRequest: { groupBy: heldGroupBy },
  } as any;
  const ledger = new LedgerService(prisma);

  // Braces: a function returned from beforeEach is run as a cleanup step.
  beforeEach(() => {
    groupBy.mockReset();
  });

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

  it('holds back withdrawal requests not yet paid out', async () => {
    heldGroupBy.mockResolvedValue([
      { accountId: 'a1', _sum: { amount: new Prisma.Decimal('70000') } },
    ]);
    const held = await ledger.heldForWithdrawals(['a1', 'a2']);
    expect(held.get('a1')?.toString()).toBe('70000');
    expect(held.get('a2')?.toString()).toBe('0');
    expect(heldGroupBy.mock.calls[0][0].where).toEqual({
      accountId: { in: ['a1', 'a2'] },
      status: { in: ['PENDING', 'APPROVED'] },
    });
  });

  it('leaves for withdrawal the balance less open requests and pending reversals', async () => {
    const D = (v: string) => new Prisma.Decimal(v);
    groupBy.mockImplementation(async (args: any) =>
      args.where.type === 'REVERSAL'
        ? [{ accountId: 'a1', _sum: { amount: D('20000') } }]
        : [
            {
              accountId: 'a1',
              direction: 'CREDIT',
              _sum: { amount: D('300000') },
            },
          ],
    );
    heldGroupBy.mockResolvedValue([
      { accountId: 'a1', _sum: { amount: D('70000') } },
    ]);

    const available = await ledger.available(['a1', 'a2']);

    expect(available.get('a1')?.toString()).toBe('210000');
    expect(available.get('a2')?.toString()).toBe('0');
    // Only reversals that take money out and are still waiting.
    const reversalQuery = groupBy.mock.calls.find(
      (c: any) => c[0].where.type === 'REVERSAL',
    )![0];
    expect(reversalQuery.where).toEqual({
      accountId: { in: ['a1', 'a2'] },
      type: 'REVERSAL',
      direction: 'DEBIT',
      status: 'PENDING',
    });
  });

  it('makes receipt numbers with the date and an unambiguous suffix', () => {
    const n = LedgerService.receiptNumber(
      'RC',
      new Date('2026-12-20T10:00:00Z'),
    );
    expect(n).toMatch(/^RC-20261220-[A-HJ-NP-Z2-9]{6}$/);
  });
});
