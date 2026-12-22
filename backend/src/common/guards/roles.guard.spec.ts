import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard.js';

function contextFor(role: string | undefined): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        user: role ? { id: 'u1', role, username: 'x' } : undefined,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);

  it('lets any signed-in user through when the route has no @Roles()', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(contextFor('SAVER'))).toBe(true);
  });

  it('allows a listed role', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'SUPER_ADMIN',
      'ADMIN',
    ]);
    expect(guard.canActivate(contextFor('ADMIN'))).toBe(true);
  });

  it('refuses a role that is not listed', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['SUPER_ADMIN']);
    expect(() => guard.canActivate(contextFor('SAVER'))).toThrow(
      ForbiddenException,
    );
  });
});
