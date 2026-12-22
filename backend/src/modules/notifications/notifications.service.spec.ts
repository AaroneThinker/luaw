import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { AnnouncementsService } from './announcements.service.js';
import { NotificationsService } from './notifications.service.js';

const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};

describe('NotificationsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    notification: { create: vi.fn(), createMany: vi.fn() },
    notificationDelivery: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    deviceToken: { upsert: vi.fn(), deleteMany: vi.fn() },
    announcement: { create: vi.fn(), findMany: vi.fn() },
  } as any;
  const sender = { kick: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const service = new NotificationsService(prisma, sender, audit);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.user.findUnique.mockResolvedValue({ phone: '+256700000001' });
  });

  describe('notify', () => {
    const base = {
      userId: 'saver-1',
      type: 'withdrawal_paid',
      title: 'Withdrawal paid',
      body: 'UGX 100,000 withdrawn. New balance: UGX 250,000.',
      data: { withdrawalId: 'w-1' },
    };

    it('saves the inbox item and queues a push for it', async () => {
      await service.notify(base);

      const item = prisma.notification.create.mock.calls[0][0].data;
      expect(item).toMatchObject({
        userId: 'saver-1',
        type: 'withdrawal_paid',
        data: { withdrawalId: 'w-1' },
      });
      expect(item).not.toHaveProperty('sms');
      expect(prisma.notificationDelivery.createMany).toHaveBeenCalledWith({
        data: [
          {
            notificationId: item.id,
            userId: 'saver-1',
            channel: 'PUSH',
            title: 'Withdrawal paid',
            body: base.body,
            data: {
              withdrawalId: 'w-1',
              type: 'withdrawal_paid',
              notificationId: item.id,
            },
          },
        ],
      });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(sender.kick).toHaveBeenCalled();
    });

    it("adds an SMS to the user's phone when asked", async () => {
      await service.notify({ ...base, sms: true });
      const rows = prisma.notificationDelivery.createMany.mock.calls[0][0].data;
      expect(rows.map((r: any) => r.channel)).toEqual(['PUSH', 'SMS']);
      expect(rows[1]).toMatchObject({
        destination: '+256700000001',
        body: base.body,
      });
    });

    it('writes inside the transaction it is given', async () => {
      const tx = {
        notification: { create: vi.fn() },
        notificationDelivery: { createMany: vi.fn() },
        user: { findUnique: vi.fn(async () => ({ phone: '+2567' })) },
      } as any;
      await service.notify({ ...base, sms: true }, tx);
      expect(tx.notification.create).toHaveBeenCalled();
      expect(tx.notificationDelivery.createMany).toHaveBeenCalled();
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });
  });

  describe('app tokens', () => {
    it('saves a token, moving it from whoever had it', async () => {
      await service.registerDevice('saver-1', {
        token: 'fcm-token-0123456789',
        platform: 'ANDROID',
      });
      expect(prisma.deviceToken.upsert).toHaveBeenCalledWith({
        where: { token: 'fcm-token-0123456789' },
        create: {
          userId: 'saver-1',
          token: 'fcm-token-0123456789',
          platform: 'ANDROID',
        },
        update: expect.objectContaining({ userId: 'saver-1' }),
      });
    });

    it('only removes own tokens', async () => {
      await service.unregisterDevice('saver-1', 'tok');
      expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'saver-1', token: 'tok' },
      });
    });
  });

  describe('retry', () => {
    it('sends a failed delivery again from the first try', async () => {
      prisma.notificationDelivery.findUnique.mockResolvedValue({
        status: 'FAILED',
        channel: 'SMS',
        lastError: '405 InsufficientBalance',
      });
      prisma.notificationDelivery.updateMany.mockResolvedValue({ count: 1 });

      expect(await service.retry('d-1', superAdmin)).toEqual({
        id: 'd-1',
        status: 'PENDING',
      });
      expect(
        prisma.notificationDelivery.updateMany.mock.calls[0][0],
      ).toMatchObject({
        where: { id: 'd-1', status: { in: ['FAILED', 'SKIPPED'] } },
        data: { status: 'PENDING', attempts: 0, claimToken: null },
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'notification_delivery.retry' }),
        prisma,
      );
      expect(sender.kick).toHaveBeenCalled();
    });

    it('refuses one already sent or still waiting', async () => {
      prisma.notificationDelivery.findUnique.mockResolvedValue({
        status: 'SENT',
      });
      prisma.notificationDelivery.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.retry('d-1', superAdmin)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('404s an unknown delivery', async () => {
      prisma.notificationDelivery.findUnique.mockResolvedValue(null);
      await expect(service.retry('d-x', superAdmin)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('deliveries', () => {
    it('shows the next try only for waiting rows', async () => {
      const at = new Date();
      prisma.notificationDelivery.findMany.mockResolvedValue([
        { id: 'd-1', status: 'PENDING', nextAttemptAt: at },
        { id: 'd-2', status: 'SENT', nextAttemptAt: at },
      ]);
      const r = await service.deliveries({ limit: 20, status: undefined });
      expect(r.items.map((d: any) => d.nextAttemptAt)).toEqual([at, null]);
      expect(r.nextCursor).toBeNull();
    });

    it('never shows a one-time code', async () => {
      prisma.notificationDelivery.findMany.mockResolvedValue([
        {
          id: 'd-1',
          status: 'PENDING',
          body: 'Your code is 482913.',
          data: { sensitive: true },
        },
        { id: 'd-2', status: 'SENT', body: 'UGX 5,000 received.', data: null },
      ]);
      const r = await service.deliveries({ limit: 20 });
      expect(r.items.map((d: any) => d.body)).toEqual([
        '[one-time code, hidden]',
        'UGX 5,000 received.',
      ]);
      expect(r.items[0]).not.toHaveProperty('data');
    });
  });

  describe('sendSms', () => {
    it('queues a bare SMS, marked sensitive when asked', async () => {
      prisma.notificationDelivery.create = vi.fn();
      await service.sendSms({
        userId: 'saver-1',
        phone: '+256700000001',
        body: 'Your code is 482913.',
        sensitive: true,
      });
      expect(prisma.notificationDelivery.create).toHaveBeenCalledWith({
        data: {
          userId: 'saver-1',
          channel: 'SMS',
          destination: '+256700000001',
          body: 'Your code is 482913.',
          data: { sensitive: true },
        },
      });
      expect(sender.kick).toHaveBeenCalled();
    });
  });
});

describe('AnnouncementsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    user: { findMany: vi.fn() },
    announcement: { create: vi.fn() },
    notification: { createMany: vi.fn() },
    notificationDelivery: { createMany: vi.fn() },
  } as any;
  const sender = { kick: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const service = new AnnouncementsService(prisma, sender, audit);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.announcement.create.mockImplementation(async ({ data }: any) => ({
      id: 'ann-1',
      ...data,
    }));
  });

  it('puts it in every active saver inbox and queues a push each, in chunks', async () => {
    prisma.user.findMany.mockResolvedValue(
      Array.from({ length: 1201 }, (_, i) => ({ id: `saver-${i}` })),
    );

    const a = await service.create(
      { title: 'Office closed', body: 'Closed on Friday.', audience: 'SAVERS' },
      superAdmin,
    );

    expect(a.recipients).toBe(1201);
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({
      role: { in: ['SAVER'] },
      status: 'ACTIVE',
      id: { not: 'super-1' },
    });
    // 500 + 500 + 201.
    expect(prisma.notification.createMany).toHaveBeenCalledTimes(3);
    expect(prisma.notificationDelivery.createMany).toHaveBeenCalledTimes(3);
    const items = prisma.notification.createMany.mock.calls[2][0].data;
    const pushes = prisma.notificationDelivery.createMany.mock.calls[2][0].data;
    expect(items).toHaveLength(201);
    expect(items[0]).toMatchObject({
      type: 'announcement',
      title: 'Office closed',
      data: { announcementId: 'ann-1' },
    });
    expect(pushes[0]).toMatchObject({
      channel: 'PUSH',
      notificationId: items[0].id,
      userId: items[0].userId,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'announcement.create' }),
      prisma,
    );
    expect(sender.kick).toHaveBeenCalled();
  });

  it('reaches Admins and Super Admins for STAFF', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    await service.create(
      { title: 'Meeting', body: 'Monday 9am.', audience: 'STAFF' },
      superAdmin,
    );
    expect(prisma.user.findMany.mock.calls[0][0].where.role).toEqual({
      in: ['ADMIN', 'SUPER_ADMIN'],
    });
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });
});
