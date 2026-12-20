import type { Role } from '../../generated/prisma/client.js';

/** The signed-in user attached to each request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  role: Role;
  username: string;
}

/** Claims inside an access token. */
export interface AccessTokenPayload {
  sub: string;
}
