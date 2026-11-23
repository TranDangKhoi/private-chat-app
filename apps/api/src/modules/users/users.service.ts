import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type {
  CurrentUserDto,
  PublicUserDto,
  SearchUsersQuery,
  UpdateProfileInput,
} from "@chat/shared";
import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import sharp from "sharp";
import { publicUserSelect, toCurrentUserDto } from "../../common/mappers.js";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";

const AVATAR_URL_PREFIX = "/uploads/avatars/";
const AVATAR_SIZE_PX = 256;
/** Refuse images above ~40 megapixels (protects against decompression bombs). */
const MAX_INPUT_PIXELS = 40_000_000;

@Injectable()
export class UsersService {
  private readonly avatarDirectory: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    const uploadDirectory = resolve(config.get("UPLOAD_DIR", { infer: true }));
    this.avatarDirectory = join(uploadDirectory, "avatars");
  }

  async getCurrentUser(userId: string): Promise<CurrentUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    return toCurrentUserDto(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<CurrentUserDto> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: input });
    return toCurrentUserDto(user);
  }

  /** Finds other users whose username or display name contains the search term. */
  searchUsers(
    currentUserId: string,
    { search, limit }: SearchUsersQuery,
  ): Promise<PublicUserDto[]> {
    return this.prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        OR: [
          { username: { contains: search, mode: "insensitive" } },
          { displayName: { contains: search, mode: "insensitive" } },
        ],
      },
      select: publicUserSelect,
      orderBy: { username: "asc" },
      take: limit,
    });
  }

  /** Normalises any accepted image into a square WebP (this also strips EXIF/GPS metadata). */
  async setAvatar(userId: string, uploadedFile: Express.Multer.File): Promise<CurrentUserDto> {
    const webpImage = await sharp(uploadedFile.buffer, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate() // apply EXIF orientation before the metadata is stripped
      .resize(AVATAR_SIZE_PX, AVATAR_SIZE_PX, { fit: "cover" })
      .webp({ quality: 85 })
      .toBuffer();

    await mkdir(this.avatarDirectory, { recursive: true });
    const avatarFileName = `${userId}-${Date.now()}.webp`;
    await writeFile(join(this.avatarDirectory, avatarFileName), webpImage);

    const userBeforeUpdate = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: `${AVATAR_URL_PREFIX}${avatarFileName}` },
    });

    await this.deleteUploadedAvatar(userBeforeUpdate?.avatarUrl);
    return toCurrentUserDto(updatedUser);
  }

  /** Removes a previous avatar file, but only if it is one we stored (not an external URL). */
  private async deleteUploadedAvatar(avatarUrl: string | null | undefined) {
    if (!avatarUrl?.startsWith(AVATAR_URL_PREFIX)) return;
    const previousFileName = avatarUrl.slice(AVATAR_URL_PREFIX.length);
    await unlink(join(this.avatarDirectory, previousFileName)).catch(() => undefined);
  }
}
