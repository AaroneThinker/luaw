import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ALLOW_TEMPORARY_PASSWORD_KEY } from '../decorators/allow-temporary-password.decorator.js';
import { ALLOW_WITHOUT_PIN_KEY } from '../decorators/allow-without-pin.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { idleMessage, isIdle } from '../security/device-idle.js';
import type { AccessTokenPayload, AuthUser } from '../types/auth-user.js';

/**
 * Global guard: every route needs a valid Bearer access token unless it is
 * marked @Public(). The user is loaded from the database on each request, so
 * a suspended user or a role change takes effect straight away. A session
 * opened on a registered device ends as soon as that device is deactivated.
 * A user with a temporary password can only change it (and read /auth/me).
 * An Admin on a linked device must choose a PIN before anything else.
 * A device left without requests for DEVICE_IDLE_MINUTES locks: its
 * sessions stop working until the app unlocks with the PIN or fingerprint.
 */
/** How often a request updates the device's lastSeenAt. */
const SEEN_EVERY_MS = 60_000;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        username: true,
        status: true,
        mustChangePassword: true,
        pinSetAt: true,
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }
    if (
      user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_TEMPORARY_PASSWORD_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      throw new ForbiddenException(
        'Choose your own password first (POST /users/me/password)',
      );
    }

    if (payload.did) {
      const device = await this.prisma.device.findFirst({
        where: { id: payload.did, agentId: user.id, status: 'ACTIVE' },
        select: { id: true, lastSeenAt: true },
      });
      if (!device) {
        throw new UnauthorizedException('This device has been deactivated');
      }
      const idleMinutes = this.config.get<number>('DEVICE_IDLE_MINUTES', 15);
      const now = new Date();
      if (isIdle(device.lastSeenAt, idleMinutes, now)) {
        throw new UnauthorizedException(idleMessage(idleMinutes));
      }
      // Each request counts as use; written at most once a minute.
      if (now.getTime() - device.lastSeenAt!.getTime() > SEEN_EVERY_MS) {
        await this.prisma.device.update({
          where: { id: device.id },
          data: { lastSeenAt: now },
        });
      }
      if (
        user.role === 'ADMIN' &&
        !user.pinSetAt &&
        !this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_PIN_KEY, [
          context.getHandler(),
          context.getClass(),
        ])
      ) {
        throw new ForbiddenException(
          'Choose a PIN for this app first (PUT /auth/pin)',
        );
      }
    }

    request.user = {
      id: user.id,
      role: user.role,
      username: user.username,
      deviceId: payload.did,
    };
    return true;
  }
}
