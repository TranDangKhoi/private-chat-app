import type { Request } from 'express';

/** Claims carried by the access token. */
export interface AccessTokenPayload {
  sub: string;
  username: string;
}

export interface AuthUser {
  id: string;
  username: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}
