import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Me, PublicUser, SearchUsersQuery, UpdateProfileInput } from '@chat/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { publicUserSelect } from '../../common/mappers.js';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toMe } from '../auth/auth.service.js';

@Injectable()
export class UsersService {
  private readonly avatarDir: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.avatarDir = join(resolve(config.get('UPLOAD_DIR', { infer: true })), 'avatars');
  }

  async me(userId: string): Promise<Me> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    return toMe(user);
  }

  async update(userId: string, input: UpdateProfileInput): Promise<Me> {
    return toMe(await this.prisma.user.update({ where: { id: userId }, data: input }));
  }

  search(userId: string, { q, limit }: SearchUsersQuery): Promise<PublicUser[]> {
    return this.prisma.user.findMany({
      where: {
        id: { not: userId },
        OR: [
          { username: { contains: q, mode: 'insensitive' } },
          { displayName: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: publicUserSelect,
      orderBy: { username: 'asc' },
      take: limit,
    });
  }

  /** Normalises any accepted image into a 256x256 WebP (this also strips EXIF/GPS metadata). */
  async setAvatar(userId: string, file: Express.Multer.File): Promise<Me> {
    const output = await sharp(file.buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(256, 256, { fit: 'cover' })
      .webp({ quality: 85 })
      .toBuffer();

    await mkdir(this.avatarDir, { recursive: true });
    const filename = `${userId}-${Date.now()}.webp`;
    await writeFile(join(this.avatarDir, filename), output);

    const previous = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: `/uploads/avatars/${filename}` },
    });

    const oldFile = previous?.avatarUrl?.startsWith('/uploads/avatars/')
      ? previous.avatarUrl.split('/').pop()
      : undefined;
    if (oldFile) await unlink(join(this.avatarDir, oldFile)).catch(() => undefined);

    return toMe(user);
  }
}
