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
    device: { findFirst: vi.fn() },
  } as any;
  const guard = new JwtAuthGuard(reflector, jwt, prisma);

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
    prisma.device.findFirst.mockResolvedValue({ id: 'dev-1' });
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

  it('makes an Admin on a device choose a PIN before anything else', async () => {
    prisma.device.findFirst.mockResolvedValue({ id: 'dev-1' });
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
    prisma.device.findFirst.mockResolvedValue({ id: 'dev-1' });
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
