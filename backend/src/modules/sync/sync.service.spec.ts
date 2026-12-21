import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { SyncService } from './sync.service.js';

const onDevice: AuthUser = {
  id: 'agent-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: 'dev-1',
};

const REG_KEY = '11111111-1111-4111-8111-111111111111';
const COL_KEY = '22222222-2222-4222-8222-222222222222';
const ACCOUNT = '33333333-3333-4333-8333-333333333333';

describe('SyncService', () => {
  const prisma = {
    syncLog: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
    saverProfile: { findUnique: vi.fn() },
    collection: { findUnique: vi.fn() },
    user: { findMany: vi.fn() },
  } as any;
  const savers = { register: vi.fn() } as any;
  const collections = { record: vi.fn() } as any;
  const service = new SyncService(prisma, savers, collections);

  const registration = (overrides: object = {}) => ({
    type: 'saver_registration' as const,
    idempotencyKey: REG_KEY,
    data: {
      fullName: 'Nakato Sarah',
      phone: '+256700123456',
      currencies: ['UGX'],
      latitude: 0.3476,
      longitude: 32.5825,
      registeredAt: '2026-12-21T09:15:00Z',
      ...overrides,
    },
  });
  const collection = (data: object) => ({
    type: 'collection' as const,
    idempotencyKey: COL_KEY,
    data: {
      amount: '50000',
      collectedAt: new Date(Date.now() - 60_000).toISOString(),
      ...data,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.saverProfile.findUnique.mockResolvedValue(null);
    prisma.collection.findUnique.mockResolvedValue(null);
    prisma.syncLog.findFirst.mockResolvedValue(null);
    savers.register.mockResolvedValue({ id: 'saver-1' });
    collections.record.mockResolvedValue({ id: 'col-1', status: 'APPROVED' });
  });

  const logged = () =>
    prisma.syncLog.create.mock.calls.map((c: any) => c[0].data);

  it('only syncs from a registered device', async () => {
    await expect(
      service.push(
        { items: [registration()] },
        { ...onDevice, deviceId: undefined },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('registers a saver offline and collects from them in one batch', async () => {
    // Once the registration is saved, its key finds the saver's account.
    prisma.saverProfile.findUnique
      .mockResolvedValueOnce(null) // registration: not seen before
      .mockResolvedValueOnce({
        user: { accounts: [{ id: ACCOUNT }] },
      });

    const result = await service.push(
      {
        items: [
          registration(),
          collection({ saverKey: REG_KEY, currency: 'ugx' }),
        ],
      },
      onDevice,
    );

    expect(result.results.map((r) => r.status)).toEqual([
      'ACCEPTED',
      'ACCEPTED',
    ]);
    expect(savers.register).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: REG_KEY,
        fullName: 'Nakato Sarah',
        latitude: 0.3476,
      }),
      onDevice,
    );
    expect(prisma.saverProfile.findUnique).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { idempotencyKey: REG_KEY } }),
    );
    expect(collections.record).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: COL_KEY,
        accountId: ACCOUNT,
        amount: '50000',
      }),
      onDevice,
    );
    expect(logged()).toEqual([
      expect.objectContaining({
        deviceId: 'dev-1',
        agentId: 'agent-1',
        idempotencyKey: REG_KEY,
        entityType: 'saver_registration',
        status: 'ACCEPTED',
      }),
      expect.objectContaining({
        idempotencyKey: COL_KEY,
        entityType: 'collection',
        status: 'ACCEPTED',
      }),
    ]);
    expect(result).toMatchObject({ accepted: 2, rejected: 0, retry: 0 });
  });

  it('reports records synced before as DUPLICATE, with the same result', async () => {
    prisma.collection.findUnique.mockResolvedValue({ id: 'col-1' });
    const result = await service.push(
      { items: [collection({ accountId: ACCOUNT })] },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'DUPLICATE',
      result: { id: 'col-1' },
    });
  });

  it('rejects one bad record and carries on with the rest', async () => {
    const result = await service.push(
      {
        items: [
          registration({ phone: '0700123456' }),
          collection({ accountId: ACCOUNT }),
        ],
      },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'REJECTED',
      error: expect.stringContaining('international format'),
    });
    expect(result.results[1].status).toBe('ACCEPTED');
    expect(savers.register).not.toHaveBeenCalled();
    expect(logged()[0]).toMatchObject({
      status: 'REJECTED',
      error: expect.stringContaining('international format'),
    });
  });

  it('applies the online rules: amounts with commas are refused', async () => {
    const result = await service.push(
      { items: [collection({ accountId: ACCOUNT, amount: '50,000' })] },
      onDevice,
    );
    expect(result.results[0].status).toBe('REJECTED');
    expect(collections.record).not.toHaveBeenCalled();
  });

  it('refuses fields the online endpoint would refuse', async () => {
    const result = await service.push(
      { items: [collection({ accountId: ACCOUNT, status: 'APPROVED' })] },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'REJECTED',
      error: expect.stringContaining('status should not exist'),
    });
  });

  it('passes on what the service refused, e.g. a reused key', async () => {
    collections.record.mockRejectedValue(
      new ConflictException(
        'This idempotency key was already used for a different collection',
      ),
    );
    const result = await service.push(
      { items: [collection({ accountId: ACCOUNT })] },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'REJECTED',
      error: 'This idempotency key was already used for a different collection',
    });
  });

  it('asks to send a collection again when its registration has not arrived yet', async () => {
    const result = await service.push(
      { items: [collection({ saverKey: REG_KEY, currency: 'UGX' })] },
      onDevice,
    );
    expect(result.results[0].status).toBe('RETRY');
    expect(collections.record).not.toHaveBeenCalled();
    expect(prisma.syncLog.create).not.toHaveBeenCalled();
  });

  it('rejects a collection whose registration was refused', async () => {
    prisma.syncLog.findFirst.mockResolvedValue({
      error: 'This phone number is already registered',
    });
    const result = await service.push(
      { items: [collection({ saverKey: REG_KEY, currency: 'UGX' })] },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'REJECTED',
      error: expect.stringContaining('This phone number is already registered'),
    });
  });

  it('needs the account or the registration key with a currency', async () => {
    const result = await service.push(
      { items: [collection({ saverKey: REG_KEY })] },
      onDevice,
    );
    expect(result.results[0].status).toBe('REJECTED');
  });

  it('keeps a record queued after an unexpected server error, without logging it as refused', async () => {
    collections.record.mockRejectedValue(new Error('connection lost'));
    const result = await service.push(
      { items: [collection({ accountId: ACCOUNT })] },
      onDevice,
    );
    expect(result.results[0]).toMatchObject({
      status: 'RETRY',
      error: 'Could not be saved right now; it will be sent again',
    });
    expect(prisma.syncLog.create).not.toHaveBeenCalled();
  });

  it('downloads savers with accounts and the key of an offline registration', async () => {
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'saver-1',
        status: 'ACTIVE',
        fullName: 'Nakato Sarah',
        phone: '+256700123456',
        saverProfile: {
          customerNumber: 'C000000001',
          qrCode: 'qr',
          nfcCardUid: null,
          area: 'Kawempe',
          idempotencyKey: REG_KEY,
        },
        accounts: [
          {
            id: ACCOUNT,
            accountNumber: 'UGX-000000001',
            currencyCode: 'UGX',
            status: 'ACTIVE',
          },
        ],
      },
    ]);
    const since = '2026-12-20T00:00:00Z';
    const page = await service.saversForDevice({ since, limit: 200 }, onDevice);
    expect(page.items[0]).toMatchObject({
      registrationKey: REG_KEY,
      accounts: [{ id: ACCOUNT, currency: 'UGX' }],
    });
    expect(page.items[0]).not.toHaveProperty('balance');
    expect(prisma.user.findMany.mock.calls[0][0].where.OR).toHaveLength(3);
  });
});
