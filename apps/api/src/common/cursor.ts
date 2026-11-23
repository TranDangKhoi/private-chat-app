import { BadRequestException } from "@nestjs/common";

/**
 * Opaque keyset cursor over (createdAt, id). Keyset pagination stays fast on large
 * tables (unlike OFFSET) and is stable while new rows are being inserted.
 */
export interface KeysetCursor {
  createdAt: Date;
  id: string;
}

export const encodeCursor = ({ createdAt, id }: KeysetCursor): string =>
  Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");

export const decodeCursor = (cursor: string): KeysetCursor => {
  const [createdAtIso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const createdAt = new Date(createdAtIso ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) throw new BadRequestException("Invalid cursor");
  return { createdAt, id };
};
