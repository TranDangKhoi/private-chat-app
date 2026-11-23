import { createHash, randomBytes } from 'node:crypto';
import type { LoginInput, Me, RegisterInput } from '@chat/shared';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AccessTokenPayload } from '../../common/auth-user.js';
import type { Env } from '../../config/env.js';
import type { User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PasswordService } from './password.service.js';

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: Me;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export const toMe = (u: User): Me => ({
  id: u.id,
  email: u.email,
  username: u.username,
  displayName: u.displayName,
  avatarUrl: u.avatarUrl,
  createdAt: u.createdAt.toISOString(),
});

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(input: RegisterInput, meta: SessionMeta): Promise<IssuedTokens> {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { username: { equals: input.username, mode: 'insensitive' } }],
      },
      select: { email: true },
    });
    if (existing) {
      throw new ConflictException(
        existing.email === input.email ? 'Email already in use' : 'Username already taken',
      );
    }

    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        displayName: input.displayName,
        passwordHash: await this.passwords.hash(input.password),
      },
    });
    return this.issue(user, meta);
  }

  async login(input: LoginInput, meta: SessionMeta): Promise<IssuedTokens> {
    const identifier = input.identifier.toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: identifier }, { username: { equals: identifier, mode: 'insensitive' } }],
      },
    });
    const ok = await this.passwords.verify(user?.passwordHash, input.password);
    if (!user || !ok) throw new UnauthorizedException('Invalid credentials');
    return this.issue(user, meta);
  }

  /** Rotates the refresh token. Reuse of a revoked token revokes every session of that user. */
  async refresh(refreshToken: string | undefined, meta: SessionMeta): Promise<IssuedTokens> {
    if (!refreshToken) throw new UnauthorizedException();

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!session) throw new UnauthorizedException();

    if (session.revokedAt) {
      await this.prisma.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    if (session.expiresAt < new Date()) throw new UnauthorizedException();

    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    return this.issue(session.user, meta);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.prisma.session.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issue(user: User, meta: SessionMeta): Promise<IssuedTokens> {
    const payload: AccessTokenPayload = { sub: user.id, username: user.username };
    const refreshToken = randomBytes(48).toString('base64url');
    const ttlDays = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const refreshExpiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    const [accessToken] = await Promise.all([
      this.jwt.signAsync(payload),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: sha256(refreshToken),
          expiresAt: refreshExpiresAt,
          userAgent: meta.userAgent?.slice(0, 255),
          ip: meta.ip,
        },
      }),
    ]);

    return { accessToken, refreshToken, refreshExpiresAt, user: toMe(user) };
  }
}
