import { UnauthorizedException } from '@nestjs/common';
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
    ...overrides,
  };
}

describe('AuthService', () => {
  let prisma: any;
  let audit: any;
  let service: AuthService;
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
    service = new AuthService(
      prisma,
      new JwtService({
        secret: 'x'.repeat(32),
        signOptions: { expiresIn: '15m' },
      }),
      config,
      audit,
    );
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
});
