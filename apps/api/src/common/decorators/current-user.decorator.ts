import { createParamDecorator, type ExecutionContext, UnauthorizedException } from "@nestjs/common";
import type { AuthenticatedRequest, AuthenticatedUser } from "../authenticated-user.js";

/** Injects the user that `JwtAuthGuard` attached to the request. */
export const CurrentUser = createParamDecorator(
  (_unusedData: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException();
    return request.user;
  },
);
