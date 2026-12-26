import { ConflictException, NotFoundException } from '@nestjs/common';
import { CurrenciesService } from './currencies.service.js';

const UGX = {
  code: 'UGX',
  name: 'Ugandan Shilling',
  symbol: 'USh',
  decimalPlaces: 0,
  isActive: true,
};

describe('CurrenciesService', () => {
  const prisma = {
    $transaction: vi.fn(),
    currency: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    account: { count: vi.fn() },
  } as any;
  const audit = { record: vi.fn() } as any;
  const service = new CurrenciesService(prisma, audit);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.currency.findUnique.mockResolvedValue(UGX);
    prisma.currency.update.mockImplementation(({ data }: any) => ({
      ...UGX,
      ...data,
    }));
  });

  describe('list', () => {
    it('gives everyone the active ones', async () => {
      prisma.currency.findMany.mockResolvedValue([UGX]);
      expect(await service.list(false)).toEqual([UGX]);
      expect(prisma.currency.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      });
    });

    it('tells the Super Admin which ones savings accounts use', async () => {
      prisma.currency.findMany.mockResolvedValue([
        { ...UGX, _count: { accounts: 12 } },
        { ...UGX, code: 'KES', isActive: false, _count: { accounts: 0 } },
      ]);
      expect(await service.list(true)).toEqual([
        { ...UGX, hasAccounts: true },
        { ...UGX, code: 'KES', isActive: false, hasAccounts: false },
      ]);
    });

    it('signing up gets active ones without their settings', async () => {
      prisma.currency.findMany.mockResolvedValue([]);
      await service.listPublic();
      expect(prisma.currency.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true, decimalPlaces: true },
      });
    });
  });

  describe('update', () => {
    it('keeps the decimal places of a currency with savings accounts', async () => {
      prisma.account.count.mockResolvedValue(3);
      await expect(
        service.update('UGX', { decimalPlaces: 2 }, 'sa-1'),
      ).rejects.toThrow(
        new ConflictException(
          'UGX has savings accounts, so its decimal places stay at 0',
        ),
      );
      expect(prisma.currency.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('changes them while no account uses it', async () => {
      prisma.account.count.mockResolvedValue(0);
      const after = await service.update('UGX', { decimalPlaces: 2 }, 'sa-1');
      expect(after.decimalPlaces).toBe(2);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'currency.update' }),
        prisma,
      );
    });

    it('still edits the rest of a currency in use', async () => {
      prisma.account.count.mockResolvedValue(3);
      await service.update(
        'UGX',
        { name: 'Uganda Shilling', decimalPlaces: 0 },
        'sa-1',
      );
      expect(prisma.account.count).not.toHaveBeenCalled();
      expect(prisma.currency.update).toHaveBeenCalledWith({
        where: { code: 'UGX' },
        data: { name: 'Uganda Shilling', decimalPlaces: 0 },
      });
    });

    it('is a 404 for an unknown code', async () => {
      prisma.currency.findUnique.mockResolvedValue(null);
      await expect(service.update('XYZ', {}, 'sa-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
