import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { DevicesService } from '../devices/devices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { newCustomerNumber, SaversService } from './savers.service.js';

const DEVICE = 'd0a1b2c3-0000-4000-8000-000000000001';
/** An Admin logged in on their registered device. */
const admin: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: DEVICE,
};

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('SaversService', () => {
  const prisma = {
    $transaction: vi.fn(),
    currency: { findMany: vi.fn() },
    device: { updateMany: vi.fn() },
    user: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    saverProfile: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    account: { create: vi.fn(), findFirst: vi.fn() },
    notification: { create: vi.fn() },
    notificationDelivery: { create: vi.fn(), createMany: vi.fn() },
  } as any;
  const accounts = { forOwner: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const otp = {
    issue: vi.fn(async () => ({
      sentTo: '+256*****111',
      expiresAt: new Date('2026-12-21T10:10:00Z'),
    })),
  } as any;
  const service = new SaversService(
    prisma,
    accounts,
    audit,
    new DevicesService(prisma, audit),
    new NotificationsService(prisma, { kick: vi.fn() } as any, audit),
    otp,
  );

  const fieldRegistration = {
    fullName: 'Nakato Sarah',
    phone: '+256700123456',
    currencies: ['UGX', 'USD'],
    idempotencyKey: '7d9f8a52-1d3e-4c1b-9a6e-1f2b3c4d5e6f',
    latitude: 0.3476,
    longitude: 32.5825,
    registeredAt: '2026-12-21T09:15:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.currency.findMany.mockImplementation(({ where }: any) =>
      where.code.in.map((code: string) => ({ code })),
    );
    prisma.device.updateMany.mockResolvedValue({ count: 1 });
    prisma.saverProfile.findUnique.mockResolvedValue(null);
    prisma.saverProfile.findFirst.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: 'saver-1' });
    prisma.account.create.mockImplementation(({ data }: any) => ({
      id: `acc-${data.currencyCode}`,
      ...data,
    }));
    accounts.forOwner.mockResolvedValue([]);
  });

  /** detail() reads the saver back after a change. */
  const savedSaver = (status = 'ACTIVE') => ({
    id: 'saver-1',
    status,
    phoneVerifiedAt: null,
    saverProfile: { customerNumber: 'C000000001' },
  });

  describe('register (by an Admin)', () => {
    it('creates an active saver with one account per currency, and audits it with device and GPS', async () => {
      prisma.user.findFirst
        .mockResolvedValueOnce(null) // uniqueness check
        .mockResolvedValueOnce(savedSaver()); // detail()

      await service.register(fieldRegistration, admin);

      const created = prisma.user.create.mock.calls[0][0].data;
      expect(created).toMatchObject({
        role: 'SAVER',
        status: 'ACTIVE',
        createdById: 'admin-1',
      });
      expect(created.username).toBe(
        created.saverProfile.create.customerNumber.toLowerCase(),
      );
      expect(created.saverProfile.create).toMatchObject({
        registeredById: 'admin-1',
        approvedById: 'admin-1',
        idempotencyKey: fieldRegistration.idempotencyKey,
        deviceId: DEVICE,
        preferredCurrencyCode: 'UGX',
        registeredAt: new Date('2026-12-21T09:15:00Z'),
      });

      const digits = created.saverProfile.create.customerNumber.slice(1);
      expect(
        prisma.account.create.mock.calls.map((c: any) => c[0].data),
      ).toEqual([
        {
          ownerId: 'saver-1',
          currencyCode: 'UGX',
          accountNumber: `UGX-${digits}`,
        },
        {
          ownerId: 'saver-1',
          currencyCode: 'USD',
          accountNumber: `USD-${digits}`,
        },
      ]);

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'saver.register',
          deviceId: DEVICE,
          latitude: '0.3476',
          longitude: '32.5825',
        }),
        prisma,
      );
    });

    it('returns the saver already saved when the same idempotency key comes again', async () => {
      prisma.saverProfile.findUnique.mockResolvedValue({
        userId: 'saver-1',
        registeredById: 'admin-1',
      });
      prisma.user.findFirst.mockResolvedValue(savedSaver());

      const result = await service.register(fieldRegistration, admin);

      expect(result.id).toBe('saver-1');
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("refuses another Admin's idempotency key", async () => {
      prisma.saverProfile.findUnique.mockResolvedValue({
        userId: 'saver-1',
        registeredById: 'someone-else',
      });
      await expect(service.register(fieldRegistration, admin)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses a device that is not registered to this Admin or is deactivated', async () => {
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.register(fieldRegistration, admin)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.device.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: DEVICE,
            agentId: 'admin-1',
            status: 'ACTIVE',
          },
        }),
      );
    });

    it('refuses an unknown or inactive currency', async () => {
      prisma.currency.findMany.mockResolvedValue([{ code: 'UGX' }]);
      await expect(service.register(fieldRegistration, admin)).rejects.toThrow(
        new BadRequestException('Currency not supported: USD'),
      );
    });

    it('refuses a preferred currency the saver is not opening', async () => {
      await expect(
        service.register(
          { ...fieldRegistration, preferredCurrency: 'EUR' },
          admin,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('reports a phone number that is already registered', async () => {
      prisma.user.findFirst.mockResolvedValue({
        phone: fieldRegistration.phone,
        username: 'someone',
        email: null,
      });
      await expect(service.register(fieldRegistration, admin)).rejects.toThrow(
        'This phone number is already registered',
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('tries again with a new customer number when the generated one is taken', async () => {
      prisma.user.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(savedSaver());
      prisma.user.create
        .mockRejectedValueOnce(uniqueViolation())
        .mockResolvedValueOnce({ id: 'saver-1' });

      await service.register(fieldRegistration, admin);

      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
      const [first, second] = prisma.user.create.mock.calls.map(
        (c: any) => c[0].data.saverProfile.create.customerNumber,
      );
      expect(first).not.toBe(second);
    });
  });

  describe('selfRegister', () => {
    it('creates a PENDING saver with a hashed password and no creator', async () => {
      const result = await service.selfRegister({
        fullName: 'Okello James',
        phone: '+256772000111',
        username: 'okello',
        password: 'a-long-passphrase',
        currencies: ['UGX'],
      });

      expect(result).toMatchObject({ id: 'saver-1', status: 'PENDING' });
      const created = prisma.user.create.mock.calls[0][0].data;
      expect(created).toMatchObject({
        role: 'SAVER',
        status: 'PENDING',
        username: 'okello',
      });
      expect(created.createdById).toBeUndefined();
      expect(created.saverProfile.create.approvedById).toBeUndefined();
      // Stored as a bcrypt hash, never as typed.
      expect(created.passwordHash).not.toContain('a-long-passphrase');
      expect(
        await bcrypt.compare('a-long-passphrase', created.passwordHash),
      ).toBe(true);
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
        'a-long-passphrase',
      );
    });

    it('sends a code to confirm the phone, in the same transaction', async () => {
      const result = await service.selfRegister({
        fullName: 'Okello James',
        phone: '+256772000111',
        username: 'okello',
        password: 'a-long-passphrase',
        currencies: ['UGX'],
      });
      expect(otp.issue).toHaveBeenCalledWith(
        { id: 'saver-1', phone: '+256772000111' },
        'PHONE_VERIFICATION',
        prisma,
      );
      expect(result.phoneVerification).toEqual({
        sentTo: '+256*****111',
        expiresAt: new Date('2026-12-21T10:10:00Z'),
      });
    });
  });

  describe('approve and reject', () => {
    it('approves a pending saver and notifies them', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findFirst.mockResolvedValue(savedSaver());

      await service.approve('saver-1', admin);

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'saver-1', role: 'SAVER', status: 'PENDING' },
        data: { status: 'ACTIVE' },
      });
      expect(prisma.saverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ approvedById: 'admin-1' }),
        }),
      );
      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'saver-1',
            type: 'account_approved',
          }),
        }),
      );
      // Push only: account approval isn't a money movement.
      expect(
        prisma.notificationDelivery.createMany.mock.calls[0][0].data,
      ).toEqual([expect.objectContaining({ channel: 'PUSH' })]);
    });

    it('only reviews pending registrations', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      prisma.user.findFirst.mockResolvedValue({ status: 'ACTIVE' });
      await expect(service.approve('saver-1', admin)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('rejects by deactivating, never deleting, and audits the reason', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findFirst.mockResolvedValue(savedSaver('DEACTIVATED'));

      await service.reject('saver-1', 'Fake ID', admin);

      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'DEACTIVATED' } }),
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'saver.reject',
          after: { status: 'DEACTIVATED', reason: 'Fake ID' },
        }),
        prisma,
      );
    });

    it('tells the person why by SMS, with no inbox item they cannot open', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      prisma.user.findUnique.mockResolvedValue({ phone: '+256700123456' });
      prisma.user.findFirst.mockResolvedValue(savedSaver('DEACTIVATED'));

      await service.reject('saver-1', 'Fake ID', admin);

      expect(prisma.notificationDelivery.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'saver-1',
          channel: 'SMS',
          destination: '+256700123456',
          body: 'Your savings sign-up was not approved. Reason: Fake ID. Visit the office if you need help.',
        }),
      });
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('sends no SMS when the review fails', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      prisma.user.findFirst.mockResolvedValue({ status: 'ACTIVE' });
      await expect(service.reject('saver-1', 'Fake ID', admin)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.notificationDelivery.create).not.toHaveBeenCalled();
    });

    it('is a 404 for someone who is not a saver', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.reject('admin-2', 'x', admin)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('lookup', () => {
    it('finds a saver by account number when no card matches', async () => {
      prisma.account.findFirst.mockResolvedValue({ ownerId: 'saver-1' });
      prisma.user.findFirst.mockResolvedValue(savedSaver());

      const result = await service.lookup('ugx-000000001');

      expect(result.id).toBe('saver-1');
      expect(prisma.account.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { accountNumber: 'UGX-000000001', owner: { role: 'SAVER' } },
        }),
      );
    });

    it('is a 404 when nothing matches', async () => {
      prisma.account.findFirst.mockResolvedValue(null);
      await expect(service.lookup('nothing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('card', () => {
    it('gives the saver their name, customer number and QR code', async () => {
      prisma.user.findFirst.mockResolvedValue({
        fullName: 'Nakato Sarah',
        saverProfile: { customerNumber: 'C000000001', qrCode: 'q-abc' },
      });

      await expect(service.card('saver-1')).resolves.toEqual({
        fullName: 'Nakato Sarah',
        customerNumber: 'C000000001',
        qrCode: 'q-abc',
      });
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'saver-1', role: 'SAVER' } }),
      );
    });

    it('is a 404 without a saver profile', async () => {
      prisma.user.findFirst.mockResolvedValue({
        fullName: 'X',
        saverProfile: null,
      });
      await expect(service.card('saver-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('openAccount', () => {
    it('reports a currency the saver already has', async () => {
      prisma.user.findFirst.mockResolvedValue({
        saverProfile: { customerNumber: 'C000000001' },
      });
      prisma.account.create.mockRejectedValue(uniqueViolation());
      await expect(
        service.openAccount('saver-1', 'UGX', admin),
      ).rejects.toThrow('This saver already has a UGX account');
    });
  });
});

describe('newCustomerNumber', () => {
  it('is C followed by 9 digits', () => {
    for (let i = 0; i < 50; i++) {
      expect(newCustomerNumber()).toMatch(/^C\d{9}$/);
    }
  });
});
