import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: 'x'.repeat(32) });
  const allowed = new Set<string>();
  const reflector = {
    getAllAndOverride: (key: string) => allowed.has(key),
  } as any;
  const prisma = {
    user: { findUnique: vi.fn() },
    device: { findFirst: vi.fn(), update: vi.fn() },
  } as any;
  const config = {
    get: (key: string, fallback: unknown) =>
      key === 'DEVICE_IDLE_MINUTES' ? 15 : fallback,
  } as any;
  const guard = new JwtAuthGuard(reflector, jwt, prisma, config);
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

  const contextFor = (token: string) => {
    const request: any = { headers: { authorization: `Bearer ${token}` } };
    return {
      request,
      ctx: {
        getHandler: () => null,
        getClass: () => null,
        switchToHttp: () => ({ getRequest: () => request }),
      } as any,
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    allowed.clear();
    prisma.user.findUnique.mockResolvedValue({
      id: 'agent-1',
      role: 'ADMIN',
      username: 'agent',
      status: 'ACTIVE',
    });
  });

  it('puts the session device on the request', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'agent-1',
      role: 'ADMIN',
      username: 'agent',
      status: 'ACTIVE',
      pinSetAt: new Date(),
    });
    prisma.device.findFirst.mockResolvedValue({
      id: 'dev-1',
      lastSeenAt: new Date(),
    });
    const { request, ctx } = contextFor(
      await jwt.signAsync({ sub: 'agent-1', did: 'dev-1' }),
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user.deviceId).toBe('dev-1');
    expect(prisma.device.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'dev-1', agentId: 'agent-1', status: 'ACTIVE' },
      }),
    );
  });

  it('locks out a session at once when its device is deactivated', async () => {
    prisma.device.findFirst.mockResolvedValue(null);
    const { ctx } = contextFor(
      await jwt.signAsync({ sub: 'agent-1', did: 'dev-1' }),
    );
    await expect(guard.canActivate(ctx)).rejects.toThrow(
      new UnauthorizedException('This device has been deactivated'),
    );
  });

  it('lets a user with a temporary password only change it', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'agent-1',
      role: 'ADMIN',
      username: 'agent',
      status: 'ACTIVE',
      mustChangePassword: true,
    });
    const { ctx } = contextFor(await jwt.signAsync({ sub: 'agent-1' }));
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    allowed.add('allowTemporaryPassword');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  describe('after a time without use', () => {
    const deviceSession = async () =>
      contextFor(await jwt.signAsync({ sub: 'boss-1', did: 'dev-1' })).ctx;
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'boss-1',
        role: 'SUPER_ADMIN',
        username: 'boss',
        status: 'ACTIVE',
      });
    });

    it('locks a device session left unused past the limit', async () => {
      prisma.device.findFirst.mockResolvedValue({
        id: 'dev-1',
        lastSeenAt: minutesAgo(16),
      });
      await expect(guard.canActivate(await deviceSession())).rejects.toThrow(
        new UnauthorizedException(
          'Locked after 15 minutes without use. Unlock with your PIN or fingerprint.',
        ),
      );
      expect(prisma.device.update).not.toHaveBeenCalled();
    });

    it('counts each request as use, writing at most once a minute', async () => {
      prisma.device.findFirst.mockResolvedValue({
        id: 'dev-1',
        lastSeenAt: minutesAgo(14),
      });
      await expect(guard.canActivate(await deviceSession())).resolves.toBe(
        true,
      );
      expect(prisma.device.update).toHaveBeenCalledWith({
        where: { id: 'dev-1' },
        data: { lastSeenAt: expect.any(Date) },
      });

      prisma.device.update.mockClear();
      prisma.device.findFirst.mockResolvedValue({
        id: 'dev-1',
        lastSeenAt: new Date(Date.now() - 20_000),
      });
      await guard.canActivate(await deviceSession());
      expect(prisma.device.update).not.toHaveBeenCalled();
    });

    it("doesn't time out web sessions", async () => {
      const { ctx } = contextFor(await jwt.signAsync({ sub: 'boss-1' }));
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    });
  });

  it('makes an Admin on a device choose a PIN before anything else', async () => {
    prisma.device.findFirst.mockResolvedValue({
      id: 'dev-1',
      lastSeenAt: new Date(),
    });
    const { ctx } = contextFor(
      await jwt.signAsync({ sub: 'agent-1', did: 'dev-1' }),
    );
    await expect(guard.canActivate(ctx)).rejects.toThrow(
      new ForbiddenException('Choose a PIN for this app first (PUT /auth/pin)'),
    );
    allowed.add('allowWithoutPin');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('needs no PIN on the web or for a Super Admin', async () => {
    const web = contextFor(await jwt.signAsync({ sub: 'agent-1' }));
    await expect(guard.canActivate(web.ctx)).resolves.toBe(true);

    prisma.user.findUnique.mockResolvedValue({
      id: 'boss-1',
      role: 'SUPER_ADMIN',
      username: 'boss',
      status: 'ACTIVE',
    });
    prisma.device.findFirst.mockResolvedValue({
      id: 'dev-1',
      lastSeenAt: new Date(),
    });
    const device = contextFor(
      await jwt.signAsync({ sub: 'boss-1', did: 'dev-1' }),
    );
    await expect(guard.canActivate(device.ctx)).resolves.toBe(true);
  });

  it('refuses a suspended user straight away', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'agent-1',
      role: 'ADMIN',
      username: 'agent',
      status: 'SUSPENDED',
    });
    const { ctx } = contextFor(await jwt.signAsync({ sub: 'agent-1' }));
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('needs no device for a session without one (the web portal)', async () => {
    const { request, ctx } = contextFor(
      await jwt.signAsync({ sub: 'agent-1' }),
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(prisma.device.findFirst).not.toHaveBeenCalled();
    expect(request.user.deviceId).toBeUndefined();
  });
});
