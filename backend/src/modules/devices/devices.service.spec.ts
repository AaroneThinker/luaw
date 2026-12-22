import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  DevicesService,
  newEnrollmentCode,
  sha256,
} from './devices.service.js';

const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};
const admin: AuthUser = { id: 'agent-1', role: 'ADMIN', username: 'agent' };

describe('DevicesService', () => {
  const prisma = {
    $transaction: vi.fn(),
    user: { findFirst: vi.fn() },
    device: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    refreshToken: { updateMany: vi.fn() },
  } as any;
  const audit = { record: vi.fn() } as any;
  const service = new DevicesService(prisma, audit);

  const device = (overrides: object = {}) => ({
    id: 'dev-1',
    agentId: 'agent-1',
    type: 'POS_TERMINAL',
    serialNumber: 'V2S123',
    status: 'ACTIVE',
    secretHash: null,
    enrollmentCodeHash: 'hash',
    enrollmentExpiresAt: new Date(Date.now() + 3_600_000),
    agent: { id: 'agent-1', fullName: 'Agent One', username: 'agent' },
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.user.findFirst.mockResolvedValue({ id: 'agent-1' });
    prisma.device.findUnique.mockResolvedValue(null);
    prisma.device.create.mockImplementation(({ data }: any) =>
      device({ ...data }),
    );
  });

  describe('register', () => {
    const dto = {
      agentId: 'agent-1',
      type: 'POS_TERMINAL' as const,
      serialNumber: 'V2S123',
      vendor: 'Sunmi',
    };

    it('returns the setup code once and stores only its hash', async () => {
      const result = await service.register(dto, superAdmin);

      expect(result.enrollmentCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      const saved = prisma.device.create.mock.calls[0][0].data;
      expect(saved.enrollmentCodeHash).toBe(sha256(result.enrollmentCode));
      expect(JSON.stringify(saved)).not.toContain(result.enrollmentCode);
      expect(result).not.toHaveProperty('enrollmentCodeHash');
      expect(result).not.toHaveProperty('secretHash');
      expect(result.setupCodePending).toBe(true);
      expect(result.linked).toBe(false);
    });

    it('refuses a serial number already registered', async () => {
      prisma.device.findUnique.mockResolvedValue({ id: 'dev-0' });
      await expect(service.register(dto, superAdmin)).rejects.toThrow(
        ConflictException,
      );
    });

    it('only registers devices for active staff', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.register(dto, superAdmin)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'agent-1',
            role: { in: ['ADMIN', 'SUPER_ADMIN'] },
            status: 'ACTIVE',
          },
        }),
      );
    });
  });

  describe('enroll', () => {
    it('links the device: stores a hash of a new secret and uses up the code', async () => {
      prisma.device.findUnique.mockResolvedValue({ id: 'dev-1' });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });

      const { deviceId, secret } = await service.enroll('K7MQ2XPA', 'agent-1');

      expect(deviceId).toBe('dev-1');
      expect(secret.length).toBeGreaterThanOrEqual(40);
      const { where, data } = prisma.device.updateMany.mock.calls[0][0];
      expect(where).toMatchObject({
        id: 'dev-1',
        enrollmentCodeHash: sha256('K7MQ2XPA'),
        agentId: 'agent-1',
        status: 'ACTIVE',
        enrollmentExpiresAt: { gt: expect.any(Date) },
      });
      expect(data).toMatchObject({
        secretHash: sha256(secret),
        enrollmentCodeHash: null,
        biometricPublicKey: null,
        challengeHash: null,
      });
    });

    it('refuses an unknown code', async () => {
      await expect(service.enroll('ZZZZZZZZ', 'agent-1')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it("refuses a code that is used, expired, or someone else's", async () => {
      prisma.device.findUnique.mockResolvedValue({ id: 'dev-1' });
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.enroll('K7MQ2XPA', 'agent-2')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('verifyLogin', () => {
    it('accepts the right secret', async () => {
      prisma.device.findFirst.mockResolvedValue({
        id: 'dev-1',
        secretHash: sha256('the-secret'),
      });
      await service.verifyLogin('dev-1', 'the-secret', 'agent-1');
      expect(prisma.device.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dev-1', agentId: 'agent-1', status: 'ACTIVE' },
        }),
      );
    });

    it('refuses a wrong secret, a device never linked, or a deactivated one', async () => {
      prisma.device.findFirst.mockResolvedValueOnce({
        id: 'dev-1',
        secretHash: sha256('the-secret'),
      });
      await expect(
        service.verifyLogin('dev-1', 'guess', 'agent-1'),
      ).rejects.toThrow(UnauthorizedException);

      prisma.device.findFirst.mockResolvedValueOnce({
        id: 'dev-1',
        secretHash: null,
      });
      await expect(
        service.verifyLogin('dev-1', 'anything', 'agent-1'),
      ).rejects.toThrow(UnauthorizedException);

      prisma.device.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.verifyLogin('dev-1', 'the-secret', 'agent-1'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('authenticate', () => {
    it("finds the device's Admin from the id and secret", async () => {
      prisma.device.findFirst.mockResolvedValue({
        id: 'dev-1',
        agentId: 'agent-1',
        secretHash: sha256('the-secret'),
        biometricPublicKey: null,
      });
      await expect(
        service.authenticate('dev-1', 'the-secret'),
      ).resolves.toEqual({
        id: 'dev-1',
        agentId: 'agent-1',
        biometricPublicKey: null,
      });
      expect(prisma.device.findFirst.mock.calls[0][0].where).toEqual({
        id: 'dev-1',
        status: 'ACTIVE',
      });
    });

    it('refuses a wrong secret or a deactivated device', async () => {
      prisma.device.findFirst.mockResolvedValueOnce({
        id: 'dev-1',
        agentId: 'agent-1',
        secretHash: sha256('the-secret'),
      });
      await expect(service.authenticate('dev-1', 'guess')).rejects.toThrow(
        UnauthorizedException,
      );
      prisma.device.findFirst.mockResolvedValueOnce(null);
      await expect(service.authenticate('dev-1', 'the-secret')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('deactivate', () => {
    it('deactivates and ends every session on the device', async () => {
      prisma.device.updateMany.mockResolvedValue({ count: 1 });
      prisma.device.findFirst.mockResolvedValue(
        device({ status: 'DEACTIVATED' }),
      );

      await service.deactivate('dev-1', 'Lost', superAdmin);

      expect(prisma.device.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: 'dev-1', status: 'ACTIVE' },
        data: {
          status: 'DEACTIVATED',
          deactivatedById: 'super-1',
          deactivationReason: 'Lost',
        },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { deviceId: 'dev-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('lets an Admin report only their own device as lost', async () => {
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      prisma.device.findFirst.mockResolvedValue(null);
      await expect(
        service.deactivate('someone-elses', 'Lost', admin),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.device.updateMany.mock.calls[0][0].where).toMatchObject({
        agentId: 'agent-1',
      });
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('says so when the device is already deactivated', async () => {
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      prisma.device.findFirst.mockResolvedValue({ status: 'DEACTIVATED' });
      await expect(
        service.deactivate('dev-1', 'Lost', superAdmin),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('newEnrollmentCode', () => {
    it('reactivates, forgets the old secret, ends sessions and can hand the device over', async () => {
      prisma.device.findUnique.mockResolvedValue(
        device({ status: 'DEACTIVATED', secretHash: 'old' }),
      );
      prisma.device.update.mockImplementation(({ data }: any) => device(data));
      prisma.user.findFirst.mockResolvedValue({ id: 'agent-2' });

      const result = await service.newEnrollmentCode(
        'dev-1',
        { agentId: 'agent-2' },
        superAdmin,
      );

      const data = prisma.device.update.mock.calls[0][0].data;
      expect(data).toMatchObject({
        agentId: 'agent-2',
        status: 'ACTIVE',
        secretHash: null,
        enrolledAt: null,
        enrollmentCodeHash: sha256(result.enrollmentCode),
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    });
  });

  it('shows Admins only their own devices', async () => {
    prisma.device.findMany.mockResolvedValue([]);
    await service.list({ limit: 20, agentId: 'agent-2' }, admin);
    expect(prisma.device.findMany.mock.calls[0][0].where.agentId).toBe(
      'agent-1',
    );
  });
});

describe('newEnrollmentCode', () => {
  it('uses only unambiguous characters', () => {
    for (let i = 0; i < 100; i++) {
      expect(newEnrollmentCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    }
  });
});
