import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { newTemporaryPassword } from '../../common/security/temporary-password.js';
import { UsersService } from './users.service.js';

const D = (v: string) => new Prisma.Decimal(v);
const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};
const admin: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  username: 'grace.a',
  deviceId: 'dev-1',
};

const staff = (overrides: object = {}) => ({
  id: 'admin-1',
  role: 'ADMIN',
  status: 'ACTIVE',
  statusReason: null,
  fullName: 'Grace Achieng',
  username: 'grace.a',
  email: null,
  phone: '+256700123456',
  lastLoginAt: null,
  lockedUntil: null,
  mustChangePassword: false,
  passwordChangedAt: null,
  createdAt: new Date(),
  createdBy: null,
  devices: [],
  ...overrides,
});

describe('UsersService', () => {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    device: { updateMany: vi.fn() },
  } as any;
  const audit = { record: vi.fn() } as any;
  const auth = {
    endAllSessions: vi.fn(),
    startSession: vi.fn(async () => ({ accessToken: 'a', refreshToken: 'r' })),
  } as any;
  const cash = {
    totals: vi.fn(async () => []),
    decimalPlaces: vi.fn(async () => new Map([['UGX', 0]])),
  } as any;
  const service = new UsersService(prisma, audit, auth, cash);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.user.findFirst.mockResolvedValue(staff());
    prisma.user.findUnique.mockResolvedValue(staff());
    prisma.user.create.mockResolvedValue({ id: 'admin-1' });
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.device.updateMany.mockResolvedValue({ count: 2 });
  });

  describe('createAdmin', () => {
    const dto = {
      fullName: 'Grace Achieng',
      username: 'grace.a',
      phone: '+256700123456',
    };

    it('adds an Admin with a temporary password they must change', async () => {
      prisma.user.findFirst
        .mockResolvedValueOnce(null) // no clash
        .mockResolvedValueOnce(staff()); // get()
      const result = await service.createAdmin(dto, superAdmin);
      const data = prisma.user.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        role: 'ADMIN',
        status: 'ACTIVE',
        mustChangePassword: true,
        createdById: 'super-1',
      });
      expect(result.temporaryPassword).toHaveLength(12);
      expect(
        await bcrypt.compare(result.temporaryPassword, data.passwordHash),
      ).toBe(true);
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
        result.temporaryPassword,
      );
    });

    it('reports a username or phone already in use', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({
        username: 'grace.a',
        phone: 'x',
        email: null,
      });
      await expect(service.createAdmin(dto, superAdmin)).rejects.toThrow(
        'This username is taken',
      );
      prisma.user.findFirst.mockResolvedValueOnce({
        username: 'other',
        phone: '+256700123456',
        email: null,
      });
      await expect(service.createAdmin(dto, superAdmin)).rejects.toThrow(
        'This phone number is already registered',
      );
    });
  });

  describe('suspend, reactivate, deactivate', () => {
    it('suspends an Admin and ends their sessions', async () => {
      await service.suspend('admin-1', 'Cash shortage', superAdmin);
      expect(prisma.user.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'admin-1', status: { in: ['ACTIVE'] } },
        data: { status: 'SUSPENDED', statusReason: 'Cash shortage' },
      });
      expect(auth.endAllSessions).toHaveBeenCalledWith('admin-1', prisma);
    });

    it("can't reactivate someone who isn't suspended", async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.reactivate('admin-1', superAdmin)).rejects.toThrow(
        "This Admin is active; they can't be made active",
      );
    });

    it('leaves Super Admins and savers alone', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(
        staff({ role: 'SUPER_ADMIN' }),
      );
      await expect(
        service.suspend('super-2', 'x x x', superAdmin),
      ).rejects.toThrow(ForbiddenException);
      prisma.user.findUnique.mockResolvedValueOnce(staff({ role: 'SAVER' }));
      await expect(
        service.suspend('saver-1', 'x x x', superAdmin),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses to deactivate an Admin who still holds cash', async () => {
      cash.totals.mockResolvedValueOnce([
        {
          agentId: 'admin-1',
          currencyCode: 'UGX',
          collected: D('300000'),
          handedOver: D('50000'),
          awaitingConfirmation: D('0'),
          paidOut: D('0'),
          collectionsReversed: D('0'),
          payoutsReversed: D('0'),
        },
      ]);
      await expect(
        service.deactivate('admin-1', 'Left the company', superAdmin),
      ).rejects.toThrow(
        'This Admin still holds UGX 250,000; record the handover before deactivating them',
      );
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('deactivates an Admin with their devices, for good', async () => {
      await service.deactivate('admin-1', 'Left the company', superAdmin);
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.user.updateMany.mock.calls[0][0].data).toEqual({
        status: 'DEACTIVATED',
        statusReason: 'Left the company',
      });
      expect(prisma.device.updateMany.mock.calls[0][0]).toMatchObject({
        where: { agentId: 'admin-1', status: 'ACTIVE' },
        data: { status: 'DEACTIVATED', enrollmentCodeHash: null },
      });
      expect(auth.endAllSessions).toHaveBeenCalled();
      expect(audit.record.mock.calls[0][0].after.devicesDeactivated).toBe(2);

      prisma.user.findUnique.mockResolvedValueOnce(
        staff({ status: 'DEACTIVATED' }),
      );
      await expect(
        service.deactivate('admin-1', 'Again', superAdmin),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('updateAdmin', () => {
    const edit = (phone: string) => {
      // No one else has the username or phone.
      prisma.user.findFirst.mockResolvedValueOnce(null);
      return service.updateAdmin('admin-1', { phone }, superAdmin);
    };

    it('clears phone confirmation when the number changes', async () => {
      await edit('+256700999999');
      expect(prisma.user.update.mock.calls[0][0].data).toMatchObject({
        phone: '+256700999999',
        phoneVerifiedAt: null,
      });
    });

    it('keeps it when the number stays the same', async () => {
      await edit('+256700123456');
      expect(prisma.user.update.mock.calls[0][0].data).not.toHaveProperty(
        'phoneVerifiedAt',
      );
    });
  });

  it('resets a password: temporary, unlocked, sessions ended', async () => {
    const result = await service.resetPassword('admin-1', superAdmin);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data).toMatchObject({
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect(
      await bcrypt.compare(result.temporaryPassword, data.passwordHash),
    ).toBe(true);
    expect(auth.endAllSessions).toHaveBeenCalledWith('admin-1', prisma);
  });

  describe('changeOwnPassword', () => {
    beforeEach(() => {
      prisma.user.findUniqueOrThrow.mockResolvedValue({
        passwordHash: bcrypt.hashSync('temporary-1', 4),
      });
    });

    it('sets the new password, clears the temporary flag and starts a fresh session', async () => {
      const tokens = await service.changeOwnPassword(
        { currentPassword: 'temporary-1', newPassword: 'my-own-passphrase' },
        admin,
      );
      const data = prisma.user.update.mock.calls[0][0].data;
      expect(data.mustChangePassword).toBe(false);
      expect(data.passwordChangedAt).toBeInstanceOf(Date);
      expect(await bcrypt.compare('my-own-passphrase', data.passwordHash)).toBe(
        true,
      );
      expect(auth.endAllSessions).toHaveBeenCalledWith('admin-1', prisma);
      expect(auth.startSession).toHaveBeenCalledWith('admin-1', 'dev-1');
      expect(tokens).toMatchObject({ accessToken: 'a' });
    });

    it('needs the current password', async () => {
      await expect(
        service.changeOwnPassword(
          { currentPassword: 'wrong', newPassword: 'my-own-passphrase' },
          admin,
        ),
      ).rejects.toThrow('The current password is wrong');
      expect(audit.record.mock.calls[0][0].action).toBe(
        'user.password_change_failed',
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses the same password again', async () => {
      await expect(
        service.changeOwnPassword(
          { currentPassword: 'temporary-1', newPassword: 'temporary-1' },
          admin,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('shows an Admin with their cash in hand, with commas', async () => {
    cash.totals.mockResolvedValueOnce([
      {
        agentId: 'admin-1',
        currencyCode: 'UGX',
        collected: D('1250000'),
        handedOver: D('0'),
        awaitingConfirmation: D('0'),
        paidOut: D('0'),
        collectionsReversed: D('0'),
        payoutsReversed: D('0'),
      },
    ]);
    const user = await service.get('admin-1');
    expect(user.cashInHand).toEqual([
      {
        currency: 'UGX',
        cashInHand: '1250000',
        cashInHandFormatted: '1,250,000',
      },
    ]);
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('makes temporary passwords without look-alike characters', () => {
    for (let i = 0; i < 50; i++) {
      expect(newTemporaryPassword()).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{12}$/);
    }
  });
});
