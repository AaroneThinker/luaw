import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service.js';

const passwordHash = bcrypt.hashSync('right-password', 4);

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    role: 'SAVER',
    status: 'ACTIVE',
    username: 'jane',
    email: 'jane@example.com',
    passwordHash,
    failedLoginAttempts: 0,
    lockedUntil: null,
    mustChangePassword: false,
    ...overrides,
  };
}

describe('AuthService', () => {
  let prisma: any;
  let audit: any;
  let devices: any;
  let service: AuthService;
  const jwt = new JwtService({
    secret: 'x'.repeat(32),
    signOptions: { expiresIn: '15m' },
  });
  const config = { get: (_key: string, fallback: unknown) => fallback } as any;

  beforeEach(() => {
    prisma = {
      user: { findFirst: vi.fn(), update: vi.fn() },
      refreshToken: {
        create: vi.fn(),
        findUnique: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    audit = { record: vi.fn() };
    devices = {
      enroll: vi.fn(),
      verifyLogin: vi.fn(),
      sessionDevice: vi.fn(),
    };
    service = new AuthService(prisma, jwt, config, audit, devices);
  });

  it('logs in with a username, case-insensitively', async () => {
    prisma.user.findFirst.mockResolvedValue(makeUser());
    const tokens = await service.login({
      identifier: 'Jane',
      password: 'right-password',
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { username: 'jane' },
    });
    expect(tokens.accessToken).toBeTruthy();
    expect(tokens.refreshToken).toBeTruthy();
    // Only a hash of the refresh token is stored.
    const stored = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(stored.tokenHash).not.toBe(tokens.refreshToken);
    expect(stored.tokenHash).toHaveLength(64);
  });

  it('tells the app when a temporary password must be changed', async () => {
    prisma.user.findFirst.mockResolvedValue(
      makeUser({ role: 'ADMIN', mustChangePassword: true }),
    );
    const result = await service.login({
      identifier: 'jane',
      password: 'right-password',
    });
    expect(result.mustChangePassword).toBe(true);
  });

  it('ends every session of a user', async () => {
    await service.endAllSessions('user-1');
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('logs in with an email address', async () => {
    prisma.user.findFirst.mockResolvedValue(makeUser());
    await service.login({
      identifier: 'JANE@example.com',
      password: 'right-password',
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { email: 'jane@example.com' },
    });
  });

  it('gives the same error for an unknown user and a wrong password', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.login({ identifier: 'nobody', password: 'x' }),
    ).rejects.toThrow('Wrong username, email or password');
    prisma.user.findFirst.mockResolvedValue(makeUser());
    await expect(
      service.login({ identifier: 'jane', password: 'wrong' }),
    ).rejects.toThrow('Wrong username, email or password');
  });

  it('locks the account after the 5th failed attempt', async () => {
    prisma.user.findFirst.mockResolvedValue(
      makeUser({ failedLoginAttempts: 4 }),
    );
    await expect(
      service.login({ identifier: 'jane', password: 'wrong' }),
    ).rejects.toThrow(UnauthorizedException);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data.lockedUntil).toBeInstanceOf(Date);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.locked' }),
    );
  });

  it('refuses a locked account even with the right password', async () => {
    prisma.user.findFirst.mockResolvedValue(
      makeUser({ lockedUntil: new Date(Date.now() + 60_000) }),
    );
    await expect(
      service.login({ identifier: 'jane', password: 'right-password' }),
    ).rejects.toThrow(/locked/);
  });

  it('refuses a self-registered saver who is still pending approval', async () => {
    prisma.user.findFirst.mockResolvedValue(makeUser({ status: 'PENDING' }));
    await expect(
      service.login({ identifier: 'jane', password: 'right-password' }),
    ).rejects.toThrow(/waiting for approval/);
  });

  it('revokes the whole login when a used refresh token comes back', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 't1',
      familyId: 'fam-1',
      userId: 'user-1',
      usedAt: new Date(),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { status: 'ACTIVE' },
    });
    await expect(service.refresh('stolen')).rejects.toThrow(/reused/);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  describe('logging in on a device', () => {
    const agent = () => makeUser({ id: 'agent-1', role: 'ADMIN' });
    const login = (extra: object) =>
      service.login({
        identifier: 'jane',
        password: 'right-password',
        ...extra,
      });

    it('links a new device with a setup code and returns its secret once', async () => {
      prisma.user.findFirst.mockResolvedValue(agent());
      devices.enroll.mockResolvedValue({ deviceId: 'dev-1', secret: 's3cret' });

      const result = await login({ enrollmentCode: 'K7MQ2XPA' });

      expect(devices.enroll).toHaveBeenCalledWith('K7MQ2XPA', 'agent-1');
      expect(result.device).toEqual({ id: 'dev-1', secret: 's3cret' });
      expect(result.mustSetPin).toBe(true);
      expect(result.idleMinutes).toBe(15);
      expect(jwt.decode(result.accessToken).did).toBe('dev-1');
      expect(prisma.refreshToken.create.mock.calls[0][0].data.deviceId).toBe(
        'dev-1',
      );
    });

    it('checks the device id and secret on later logins', async () => {
      prisma.user.findFirst.mockResolvedValue(agent());
      const result = await login({
        deviceId: 'dev-1',
        deviceSecret: 's3cret-from-secure-storage',
      });
      expect(devices.verifyLogin).toHaveBeenCalledWith(
        'dev-1',
        's3cret-from-secure-storage',
        'agent-1',
      );
      expect(result.device).toBeUndefined();
      expect(jwt.decode(result.accessToken).did).toBe('dev-1');
    });

    it('stops asking for a PIN once one is set, and clears wrong PINs', async () => {
      prisma.user.findFirst.mockResolvedValue(
        makeUser({ id: 'agent-1', role: 'ADMIN', pinSetAt: new Date() }),
      );
      const result = await login({
        deviceId: 'dev-1',
        deviceSecret: 's3cret-from-secure-storage',
      });
      expect(result.mustSetPin).toBe(false);
      expect(prisma.user.update.mock.calls[0][0].data).toMatchObject({
        pinFailedAttempts: 0,
      });
    });

    it('audits a refused device without counting a failed password attempt', async () => {
      prisma.user.findFirst.mockResolvedValue(agent());
      devices.verifyLogin.mockRejectedValue(
        new UnauthorizedException('This device is not registered to you'),
      );
      await expect(
        login({ deviceId: 'dev-1', deviceSecret: 'x'.repeat(30) }),
      ).rejects.toThrow(UnauthorizedException);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'auth.device_refused' }),
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it("doesn't take devices from savers", async () => {
      prisma.user.findFirst.mockResolvedValue(makeUser());
      await expect(login({ enrollmentCode: 'K7MQ2XPA' })).rejects.toThrow(
        BadRequestException,
      );
      expect(devices.enroll).not.toHaveBeenCalled();
    });

    it('leaves the device out of a login without one (the web portal)', async () => {
      prisma.user.findFirst.mockResolvedValue(agent());
      const result = await login({});
      expect(jwt.decode(result.accessToken).did).toBeUndefined();
    });

    it('ends the session on refresh once the device is deactivated', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 't1',
        familyId: 'fam-1',
        userId: 'agent-1',
        deviceId: 'dev-1',
        usedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { status: 'ACTIVE' },
      });
      devices.sessionDevice.mockResolvedValue(null);
      await expect(service.refresh('token')).rejects.toThrow(/deactivated/);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'fam-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('ends a device session left unused too long instead of renewing it', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 't1',
        familyId: 'fam-1',
        userId: 'agent-1',
        deviceId: 'dev-1',
        usedAt: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { status: 'ACTIVE' },
      });
      devices.sessionDevice.mockResolvedValue({
        id: 'dev-1',
        lastSeenAt: new Date(Date.now() - 16 * 60_000),
      });
      await expect(service.refresh('token')).rejects.toThrow(
        /Locked after 15 minutes without use/,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'fam-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();

      devices.sessionDevice.mockResolvedValue({
        id: 'dev-1',
        lastSeenAt: new Date(Date.now() - 5 * 60_000),
      });
      await expect(service.refresh('token')).resolves.toMatchObject({
        tokenType: 'Bearer',
      });
    });
  });
});
