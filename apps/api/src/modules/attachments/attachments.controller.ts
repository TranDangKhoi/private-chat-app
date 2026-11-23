import { type AttachmentDto, MAX_ATTACHMENTS_PER_MESSAGE } from "@chat/shared";
import { Controller, Post, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import type { AuthenticatedUser } from "../../common/authenticated-user.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { AttachmentsService } from "./attachments.service.js";

@Controller("attachments")
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /**
   * Upload step of sending files: multipart form with one or more `files` fields.
   * Returns attachment ids to include in the next `message:send`.
   * The per-file size limit comes from `MAX_UPLOAD_BYTES` (see attachments.module.ts).
   */
  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(FilesInterceptor("files", MAX_ATTACHMENTS_PER_MESSAGE))
  uploadAttachments(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() uploadedFiles: Express.Multer.File[] | undefined,
  ): Promise<AttachmentDto[]> {
    return this.attachmentsService.saveUploads(user.id, uploadedFiles ?? []);
  }
}
