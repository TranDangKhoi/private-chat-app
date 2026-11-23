import {
  type AuthResponse,
  type LoginInput,
  loginSchema,
  type RegisterInput,
  registerSchema,
} from "@chat/shared";
import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { Public } from "../../common/decorators/public.decorator.js";
import type { Env } from "../../config/env.js";
import { AuthService, type ClientInfo, type IssuedTokens } from "./auth.service.js";

const REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
/** The cookie is only sent to auth endpoints, never to the rest of the API. */
const REFRESH_TOKEN_COOKIE_PATH = "/api/auth";

@Public()
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post("register")
  async register(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.register(body, this.getClientInfo(request));
    return this.sendTokens(response, tokens);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const tokens = await this.authService.login(body, this.getClientInfo(request));
    return this.sendTokens(response, tokens);
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    try {
      const tokens = await this.authService.refresh(
        this.readRefreshTokenCookie(request),
        this.getClientInfo(request),
      );
      return this.sendTokens(response, tokens);
    } catch (error) {
      this.clearRefreshTokenCookie(response);
      throw error;
    }
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout(this.readRefreshTokenCookie(request));
    this.clearRefreshTokenCookie(response);
  }

  /** Puts the refresh token in an httpOnly cookie and returns the access token in the body. */
  private sendTokens(response: Response, tokens: IssuedTokens): AuthResponse {
    response.cookie(REFRESH_TOKEN_COOKIE_NAME, tokens.refreshToken, {
      httpOnly: true,
      secure: this.config.get("NODE_ENV", { infer: true }) === "production",
      sameSite: "lax",
      path: REFRESH_TOKEN_COOKIE_PATH,
      expires: tokens.refreshTokenExpiresAt,
    });
    return { accessToken: tokens.accessToken, user: tokens.user };
  }

  private clearRefreshTokenCookie(response: Response) {
    response.clearCookie(REFRESH_TOKEN_COOKIE_NAME, { path: REFRESH_TOKEN_COOKIE_PATH });
  }

  private readRefreshTokenCookie(request: Request): string | undefined {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const refreshToken = cookies?.[REFRESH_TOKEN_COOKIE_NAME];
    return typeof refreshToken === "string" ? refreshToken : undefined;
  }

  private getClientInfo(request: Request): ClientInfo {
    return { userAgent: request.get("user-agent"), ipAddress: request.ip };
  }
}
