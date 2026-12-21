import type { Role } from '../../generated/prisma/client.js';

/** The signed-in user attached to each request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  role: Role;
  username: string;
  /** The registered phone or POS terminal this session was opened on, if any. */
  deviceId?: string;
}

/** Claims inside an access token. */
export interface AccessTokenPayload {
  sub: string;
  /** Device id, when the login came from a linked device. */
  did?: string;
}
