import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AttachmentDto } from "@chat/shared";
import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { toAttachmentDto } from "../../common/mappers.js";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";

export const ATTACHMENT_URL_PREFIX = "/uploads/attachments/";

/** Image types we can safely re-encode and show inline. Anything else becomes a download. */
const INLINE_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);
/** Longest side of a stored image. Larger photos are scaled down. */
const MAX_IMAGE_DIMENSION_PX = 2048;
/** Refuse images above ~40 megapixels (protects against decompression bombs). */
const MAX_INPUT_PIXELS = 40_000_000;
const MAX_FILE_NAME_LENGTH = 200;

interface StoredFile {
  bytes: Buffer;
  /** Includes the dot, or is empty for non-image files. */
  extension: string;
  mimeType: string;
  widthPx: number | null;
  heightPx: number | null;
}

/**
 * Multer decodes multipart file names as latin1, which garbles non-ASCII names
 * (e.g. Vietnamese or emoji). Re-decode them as UTF-8.
 */
const decodeUploadedFileName = (latin1FileName: string) =>
  Buffer.from(latin1FileName, "latin1").toString("utf8");

/** Keeps the name readable for display while removing path separators and control chars. */
const sanitizeFileName = (fileName: string) => {
  const withoutUnsafeCharacters = fileName
    .replace(/[\\/]/g, "_")
    // oxlint-disable-next-line no-control-regex -- stripping control characters on purpose
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return withoutUnsafeCharacters.slice(-MAX_FILE_NAME_LENGTH) || "file";
};

@Injectable()
export class AttachmentsService {
  private readonly attachmentDirectory: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    const uploadDirectory = resolve(config.get("UPLOAD_DIR", { infer: true }));
    this.attachmentDirectory = join(uploadDirectory, "attachments");
  }

  /**
   * Stores uploaded files as not-yet-sent attachments. They are linked to a message when
   * the uploader sends one with these attachment ids.
   */
  async saveUploads(uploaderId: string, uploadedFiles: Express.Multer.File[]) {
    if (uploadedFiles.length === 0) throw new BadRequestException("No files were uploaded");
    await mkdir(this.attachmentDirectory, { recursive: true });
    return Promise.all(uploadedFiles.map((file) => this.saveUpload(uploaderId, file)));
  }

  private async saveUpload(
    uploaderId: string,
    uploadedFile: Express.Multer.File,
  ): Promise<AttachmentDto> {
    // Trust the file's actual bytes, not the name or the browser-supplied Content-Type.
    const detectedType = await fileTypeFromBuffer(uploadedFile.buffer);
    const isInlineImage = !!detectedType && INLINE_IMAGE_MIME_TYPES.has(detectedType.mime);

    const storedFile: StoredFile = isInlineImage
      ? await this.processImage(uploadedFile.buffer, detectedType.mime)
      : {
          bytes: uploadedFile.buffer,
          // No extension on purpose: the file is then served as application/octet-stream,
          // so a browser never renders an uploaded .html/.svg page from our origin.
          extension: "",
          mimeType: detectedType?.mime ?? "application/octet-stream",
          widthPx: null,
          heightPx: null,
        };

    const storedFileName = `${randomUUID()}${storedFile.extension}`;
    await writeFile(join(this.attachmentDirectory, storedFileName), storedFile.bytes);

    const attachment = await this.prisma.messageAttachment.create({
      data: {
        uploaderId,
        kind: isInlineImage ? "IMAGE" : "FILE",
        url: `${ATTACHMENT_URL_PREFIX}${storedFileName}`,
        originalFileName: sanitizeFileName(decodeUploadedFileName(uploadedFile.originalname)),
        mimeType: storedFile.mimeType,
        sizeBytes: storedFile.bytes.length,
        widthPx: storedFile.widthPx,
        heightPx: storedFile.heightPx,
      },
    });
    return toAttachmentDto(attachment);
  }

  /**
   * Re-encodes photos as WebP (smaller, and strips EXIF/GPS metadata). GIFs are kept
   * as-is so animations still play.
   */
  private async processImage(imageBytes: Buffer, mimeType: string): Promise<StoredFile> {
    try {
      if (mimeType === "image/gif") {
        const metadata = await sharp(imageBytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
        return {
          bytes: imageBytes,
          extension: ".gif",
          mimeType,
          widthPx: metadata.width ?? null,
          // For animations `height` is all frames stacked; `pageHeight` is one frame.
          heightPx: metadata.pageHeight ?? metadata.height ?? null,
        };
      }

      const { data, info } = await sharp(imageBytes, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate() // apply EXIF orientation before the metadata is stripped
        .resize({
          width: MAX_IMAGE_DIMENSION_PX,
          height: MAX_IMAGE_DIMENSION_PX,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      return {
        bytes: data,
        extension: ".webp",
        mimeType: "image/webp",
        widthPx: info.width,
        heightPx: info.height,
      };
    } catch {
      throw new BadRequestException("This image could not be read. It may be corrupted.");
    }
  }
}
