import type { Request } from "express";

/** Claims carried by the access token. */
export interface AccessTokenPayload {
  sub: string;
  username: string;
}

export interface AuthenticatedUser {
  id: string;
  username: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
