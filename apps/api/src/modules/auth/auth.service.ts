import { createHash, randomBytes } from "node:crypto";
import type { CurrentUserDto, LoginInput, RegisterInput } from "@chat/shared";
import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { AccessTokenPayload } from "../../common/authenticated-user.js";
import { toCurrentUserDto } from "../../common/mappers.js";
import type { Env } from "../../config/env.js";
import type { User } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { PasswordService } from "./password.service.js";

/** Information about the device/browser a session was created from. */
export interface ClientInfo {
  userAgent?: string;
  ipAddress?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: CurrentUserDto;
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/** Only a hash of each refresh token is stored, so a database leak does not leak sessions. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly passwordService: PasswordService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(input: RegisterInput, clientInfo: ClientInfo): Promise<IssuedTokens> {
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { username: { equals: input.username, mode: "insensitive" } }],
      },
      select: { email: true },
    });
    if (existingUser) {
      throw new ConflictException(
        existingUser.email === input.email ? "Email already in use" : "Username already taken",
      );
    }

    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        displayName: input.displayName,
        passwordHash: await this.passwordService.hash(input.password),
      },
    });
    return this.issueTokens(user, clientInfo);
  }

  async login(input: LoginInput, clientInfo: ClientInfo): Promise<IssuedTokens> {
    const emailOrUsername = input.identifier.toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: emailOrUsername },
          { username: { equals: emailOrUsername, mode: "insensitive" } },
        ],
      },
    });
    const isPasswordCorrect = await this.passwordService.verify(user?.passwordHash, input.password);
    if (!user || !isPasswordCorrect) throw new UnauthorizedException("Invalid credentials");
    return this.issueTokens(user, clientInfo);
  }

  /** Rotates the refresh token. Reuse of a revoked token revokes every session of that user. */
  async refresh(refreshToken: string | undefined, clientInfo: ClientInfo): Promise<IssuedTokens> {
    if (!refreshToken) throw new UnauthorizedException();

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!session) throw new UnauthorizedException();

    if (session.revokedAt) {
      await this.prisma.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException("Refresh token reuse detected");
    }
    if (session.expiresAt < new Date()) throw new UnauthorizedException();

    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    return this.issueTokens(session.user, clientInfo);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(user: User, clientInfo: ClientInfo): Promise<IssuedTokens> {
    const payload: AccessTokenPayload = { sub: user.id, username: user.username };
    const refreshToken = randomBytes(48).toString("base64url");
    const refreshTokenLifetimeDays = this.config.get("REFRESH_TOKEN_TTL_DAYS", { infer: true });
    const refreshTokenExpiresAt = new Date(
      Date.now() + refreshTokenLifetimeDays * MILLISECONDS_PER_DAY,
    );

    const [accessToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(refreshToken),
          expiresAt: refreshTokenExpiresAt,
          userAgent: clientInfo.userAgent?.slice(0, 255),
          ip: clientInfo.ipAddress,
        },
      }),
    ]);

    return { accessToken, refreshToken, refreshTokenExpiresAt, user: toCurrentUserDto(user) };
  }
}
