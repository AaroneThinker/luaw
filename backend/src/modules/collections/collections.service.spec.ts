import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CollectionsService } from './collections.service.js';

const D = (v: string) => new Prisma.Decimal(v);
/** An Admin logged in on their registered device. */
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

describe('CollectionsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    account: { findUnique: vi.fn() },
    device: { updateMany: vi.fn() },
    ledgerEntry: { create: vi.fn(), updateMany: vi.fn() },
    collection: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      aggregate: vi.fn(),
    },
    collectionLimit: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    currency: { findUnique: vi.fn() },
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(async () => ({ phone: '+256700000001' })),
    },
    notification: { create: vi.fn() },
    notificationDelivery: { createMany: vi.fn() },
  } as any;
  const ledger = { balance: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const config = { get: (_key: string, fallback: string) => fallback } as any;
  const service = new CollectionsService(
    prisma,
    ledger,
    audit,
    new DevicesService(prisma, audit),
    new NotificationsService(prisma, { kick: vi.fn() } as any, audit),
    config,
  );

  const recentTime = () => new Date(Date.now() - 60_000).toISOString();
  const request = (overrides: object = {}) => ({
    idempotencyKey: '7d9f8a52-1d3e-4c1b-9a6e-1f2b3c4d5e6f',
    accountId: 'acc-1',
    amount: '50000',
    collectedAt: recentTime(),
    latitude: 0.3476,
    longitude: 32.5825,
    ...overrides,
  });

  const account = (overrides: object = {}) => ({
    id: 'acc-1',
    ownerId: 'saver-1',
    accountNumber: 'UGX-000000001',
    currencyCode: 'UGX',
    status: 'ACTIVE',
    currency: { code: 'UGX', decimalPlaces: 0 },
    owner: { id: 'saver-1', role: 'SAVER', status: 'ACTIVE' },
    ...overrides,
  });

  /** A saved collection as the receipt query returns it. */
  const saved = (overrides: object = {}) => ({
    id: 'col-1',
    idempotencyKey: '7d9f8a52-1d3e-4c1b-9a6e-1f2b3c4d5e6f',
    agentId: 'admin-1',
    saverId: 'saver-1',
    accountId: 'acc-1',
    amount: D('50000'),
    balanceAfter: D('350000'),
    collectedAt: new Date(),
    syncedAt: new Date(),
    deviceId: 'device-1',
    latitude: null,
    longitude: null,
    account: account(),
    saver: {
      id: 'saver-1',
      fullName: 'Nakato Sarah',
      saverProfile: { customerNumber: 'C000000001' },
    },
    agent: { id: 'admin-1', fullName: 'Agent One' },
    ledgerEntry: {
      id: 'entry-1',
      receiptNumber: 'RC-20261221-ABC234',
      status: 'APPROVED',
      description: 'Cash collection',
      reason: null,
      reversals: [],
    },
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.collection.findUnique.mockResolvedValue(null);
    prisma.account.findUnique.mockResolvedValue(account());
    prisma.device.updateMany.mockResolvedValue({ count: 1 });
    prisma.collectionLimit.findMany.mockResolvedValue([]);
    prisma.collection.aggregate.mockResolvedValue({ _sum: { amount: null } });
    prisma.ledgerEntry.create.mockImplementation(({ data }: any) => ({
      id: 'entry-1',
      ...data,
    }));
    prisma.collection.create.mockImplementation(({ data }: any) => ({
      id: 'col-1',
      ...data,
    }));
    prisma.collection.findFirst.mockResolvedValue(saved());
    ledger.balance.mockResolvedValue(D('350000'));
  });

  const createdEntry = () => prisma.ledgerEntry.create.mock.calls[0][0].data;
  const notification = () => prisma.notification.create.mock.calls[0][0].data;

  describe('record', () => {
    it('credits the ledger, keeps the receipt balance and tells the saver with commas', async () => {
      const dto = request();
      const receipt = await service.record(dto, admin);

      expect(createdEntry()).toMatchObject({
        accountId: 'acc-1',
        type: 'COLLECTION',
        direction: 'CREDIT',
        status: 'APPROVED',
        createdById: 'admin-1',
        occurredAt: new Date(dto.collectedAt),
      });
      expect(createdEntry().amount.toString()).toBe('50000');
      expect(createdEntry().receiptNumber).toMatch(/^RC-\d{8}-\w{6}$/);

      const collection = prisma.collection.create.mock.calls[0][0].data;
      expect(collection).toMatchObject({
        idempotencyKey: dto.idempotencyKey,
        agentId: 'admin-1',
        saverId: 'saver-1',
        currencyCode: 'UGX',
        ledgerEntryId: 'entry-1',
        deviceId: 'device-1',
      });
      expect(collection.balanceAfter.toString()).toBe('350000');
      expect(ledger.balance).toHaveBeenCalledWith('acc-1', prisma);

      expect(notification()).toMatchObject({
        userId: 'saver-1',
        type: 'collection_recorded',
      });
      expect(notification().body).toMatch(
        /^UGX 50,000 received\. New balance: UGX 350,000\. Receipt no\. RC-/,
      );
      // A receipt by push and by SMS to the saver's phone.
      expect(
        prisma.notificationDelivery.createMany.mock.calls[0][0].data,
      ).toEqual([
        expect.objectContaining({ channel: 'PUSH', userId: 'saver-1' }),
        expect.objectContaining({
          channel: 'SMS',
          destination: '+256700000001',
          body: notification().body,
        }),
      ]);

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'collection.record',
          deviceId: 'device-1',
          latitude: '0.3476',
        }),
        prisma,
      );
      expect(receipt).toMatchObject({
        amountFormatted: '50,000',
        balanceAfterFormatted: '350,000',
        status: 'APPROVED',
      });
    });

    it('returns the receipt already issued when the same collection is sent again', async () => {
      prisma.collection.findUnique.mockResolvedValue(saved());
      const receipt = await service.record(request(), admin);
      expect(receipt.id).toBe('col-1');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses an idempotency key reused for a different amount', async () => {
      prisma.collection.findUnique.mockResolvedValue(saved());
      await expect(
        service.record(request({ amount: '60000' }), admin),
      ).rejects.toThrow(ConflictException);
    });

    it("refuses another Admin's idempotency key", async () => {
      prisma.collection.findUnique.mockResolvedValue(
        saved({ agentId: 'admin-2' }),
      );
      await expect(service.record(request(), admin)).rejects.toThrow(
        ConflictException,
      );
    });

    it("returns the other request's receipt when a retry races the first send", async () => {
      prisma.collection.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(saved());
      prisma.collection.create.mockRejectedValueOnce(uniqueViolation());
      const receipt = await service.record(request(), admin);
      expect(receipt.id).toBe('col-1');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it("refuses an account that is not a saver's", async () => {
      prisma.account.findUnique.mockResolvedValue(
        account({ owner: { id: 'x', role: 'ADMIN', status: 'ACTIVE' } }),
      );
      await expect(service.record(request(), admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('refuses a saver who is not active', async () => {
      prisma.account.findUnique.mockResolvedValue(
        account({ owner: { id: 'saver-1', role: 'SAVER', status: 'PENDING' } }),
      );
      await expect(service.record(request(), admin)).rejects.toThrow(
        'This saver is pending',
      );
    });

    it('refuses decimals the currency does not have', async () => {
      await expect(
        service.record(request({ amount: '500.50' }), admin),
      ).rejects.toThrow('UGX amounts must be whole numbers above 0');
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('makes Admins record collections from a registered device', async () => {
      await expect(
        service.record(request(), { ...admin, deviceId: undefined }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('takes the device from the session, never from the request', async () => {
      await service.record(request(), admin);
      expect(prisma.device.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'device-1', agentId: 'admin-1', status: 'ACTIVE' },
        }),
      );
      expect(prisma.collection.create.mock.calls[0][0].data.deviceId).toBe(
        'device-1',
      );
    });

    it('refuses a device that was deactivated since login', async () => {
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.record(request(), admin)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('refuses a time in the future (wrong device clock) or too long ago', async () => {
      const future = new Date(Date.now() + 3_600_000).toISOString();
      await expect(
        service.record(request({ collectedAt: future }), admin),
      ).rejects.toThrow(BadRequestException);
      const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
      await expect(
        service.record(request({ collectedAt: old }), admin),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('limits', () => {
    const limit = (
      agentId: string | null,
      perTxnMax: string,
      perDayMax: string,
    ) => ({
      id: `limit-${agentId}`,
      currencyCode: 'UGX',
      agentId,
      perTxnMax: D(perTxnMax),
      perDayMax: D(perDayMax),
    });

    it('holds a collection above the single-collection limit for approval', async () => {
      prisma.collectionLimit.findMany.mockResolvedValue([
        limit(null, '40000', '1000000'),
      ]);
      await service.record(request(), admin);

      expect(createdEntry().status).toBe('PENDING');
      expect(createdEntry().description).toContain('single collection');
      expect(notification().type).toBe('collection_pending');
      expect(notification().body).toContain('UGX 50,000 recorded');
    });

    it("holds a collection that takes the day's total above the daily limit, counting from local midnight", async () => {
      prisma.collectionLimit.findMany.mockResolvedValue([
        limit(null, '100000', '120000'),
      ]);
      prisma.collection.aggregate.mockResolvedValue({
        _sum: { amount: D('80000') },
      });

      await service.record(request(), admin);

      expect(createdEntry().status).toBe('PENDING');
      expect(prisma.$queryRaw).toHaveBeenCalled(); // locks the Admin's row
      const where = prisma.collection.aggregate.mock.calls[0][0].where;
      expect(where).toMatchObject({
        agentId: 'admin-1',
        currencyCode: 'UGX',
        ledgerEntry: { is: { status: { not: 'REJECTED' } } },
      });
      // Kampala is UTC+3, so the business day starts at 21:00 UTC.
      expect(where.collectedAt.gte.toISOString()).toMatch(/T21:00:00.000Z$/);
    });

    it("uses the Admin's own limit over the default", async () => {
      prisma.collectionLimit.findMany.mockResolvedValue([
        limit(null, '10000', '10000'),
        limit('admin-1', '100000', '500000'),
      ]);
      await service.record(request(), admin);
      expect(createdEntry().status).toBe('APPROVED');
    });

    it("doesn't limit the Super Admin", async () => {
      await service.record(request(), superAdmin);
      expect(prisma.collectionLimit.findMany).not.toHaveBeenCalled();
      expect(createdEntry().status).toBe('APPROVED');
    });

    it('refuses a per-collection limit above the daily one', async () => {
      await expect(
        service.setLimit(
          { currencyCode: 'UGX', perTxnMax: '200', perDayMax: '100' },
          superAdmin,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('updates the default limit in place (MySQL unique indexes allow many NULLs)', async () => {
      prisma.currency.findUnique.mockResolvedValue({
        code: 'UGX',
        decimalPlaces: 0,
      });
      prisma.collectionLimit.findFirst.mockResolvedValue(
        limit(null, '1000', '5000'),
      );
      prisma.collectionLimit.update.mockResolvedValue({ id: 'limit-null' });
      prisma.collectionLimit.findMany.mockResolvedValue([]);

      await service.setLimit(
        { currencyCode: 'UGX', perTxnMax: '2000000', perDayMax: '10000000' },
        superAdmin,
      );

      expect(prisma.collectionLimit.findFirst).toHaveBeenCalledWith({
        where: { currencyCode: 'UGX', agentId: null },
      });
      expect(prisma.collectionLimit.create).not.toHaveBeenCalled();
      expect(prisma.collectionLimit.update).toHaveBeenCalled();
    });
  });

  describe('approve and reject', () => {
    beforeEach(() => {
      prisma.collection.findUnique.mockResolvedValue(
        saved({
          ledgerEntry: {
            id: 'entry-1',
            receiptNumber: 'RC-20261221-ABC234',
            status: 'PENDING',
          },
        }),
      );
    });

    it('approves a pending collection and tells the saver the new balance', async () => {
      prisma.ledgerEntry.updateMany.mockResolvedValue({ count: 1 });
      ledger.balance.mockResolvedValue(D('400000'));

      await service.approve('col-1', superAdmin);

      expect(prisma.ledgerEntry.updateMany).toHaveBeenCalledWith({
        where: { id: 'entry-1', status: 'PENDING' },
        data: expect.objectContaining({
          status: 'APPROVED',
          reviewedById: 'super-1',
        }),
      });
      expect(notification().body).toBe(
        'UGX 50,000 approved. New balance: UGX 400,000. Receipt no. RC-20261221-ABC234',
      );
    });

    it('rejects with a reason the saver is told', async () => {
      prisma.ledgerEntry.updateMany.mockResolvedValue({ count: 1 });
      await service.reject('col-1', 'Cash not handed over', superAdmin);
      expect(prisma.ledgerEntry.updateMany.mock.calls[0][0].data).toMatchObject(
        { status: 'REJECTED', reason: 'Cash not handed over' },
      );
      expect(notification().body).toContain('Reason: Cash not handed over');
    });

    it('only reviews collections that are waiting', async () => {
      prisma.ledgerEntry.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.approve('col-1', superAdmin)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });
  });

  describe('list and receipt', () => {
    it('shows an Admin only their own collections, whatever agentId they ask for', async () => {
      prisma.collection.findMany.mockResolvedValue([]);
      await service.list({ limit: 20, agentId: 'admin-2' }, admin);
      expect(prisma.collection.findMany.mock.calls[0][0].where.agentId).toBe(
        'admin-1',
      );
    });

    it('lets the Super Admin filter by Admin', async () => {
      prisma.collection.findMany.mockResolvedValue([]);
      await service.list({ limit: 20, agentId: 'admin-2' }, superAdmin);
      expect(prisma.collection.findMany.mock.calls[0][0].where.agentId).toBe(
        'admin-2',
      );
    });

    it("hides another Admin's receipt", async () => {
      prisma.collection.findFirst.mockResolvedValue(null);
      await expect(service.receipt('col-1', admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.collection.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'col-1', agentId: 'admin-1' } }),
      );
    });
  });
});
