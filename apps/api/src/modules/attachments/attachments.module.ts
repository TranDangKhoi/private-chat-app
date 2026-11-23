import { MAX_ATTACHMENTS_PER_MESSAGE } from "@chat/shared";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MulterModule } from "@nestjs/platform-express";
import type { Env } from "../../config/env.js";
import { AttachmentsController } from "./attachments.controller.js";
import { AttachmentsService } from "./attachments.service.js";

@Module({
  imports: [
    // Files are kept in memory (not written by Multer) so we can inspect and re-encode them first.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        limits: {
          fileSize: config.get("MAX_UPLOAD_BYTES", { infer: true }),
          files: MAX_ATTACHMENTS_PER_MESSAGE,
        },
      }),
    }),
  ],
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
})
export class AttachmentsModule {}
