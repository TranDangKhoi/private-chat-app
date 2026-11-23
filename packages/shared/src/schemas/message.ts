import { z } from "zod";
import type { PublicUserDto } from "./user.js";

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;

/**
 * The fields of a "send message" request. Use `sendMessageSchema` to validate; this plain
 * object version exists so other schemas can `.extend()` it (refined schemas can't be extended).
 */
export const sendMessageFieldsSchema = z.object({
  content: z.string().trim().max(MAX_MESSAGE_LENGTH).default(""),
  /** Ids returned by `POST /api/attachments`, uploaded before sending. */
  attachmentIds: z.array(z.uuid()).max(MAX_ATTACHMENTS_PER_MESSAGE).default([]),
  /** Client-generated id so the sender can reconcile optimistic messages. */
  clientMessageId: z.string().max(64).optional(),
});

/** A message needs text, at least one attachment, or both. */
export const hasTextOrAttachments = (message: { content: string; attachmentIds: string[] }) =>
  message.content.length > 0 || message.attachmentIds.length > 0;

export const sendMessageSchema = sendMessageFieldsSchema.refine(hasTextOrAttachments, {
  message: "A message needs text or at least one attachment",
  path: ["content"],
});
/** What a client sends (defaults not applied yet). */
export type SendMessageInput = z.input<typeof sendMessageSchema>;
/** What the server works with after validation (defaults applied). */
export type SendMessageData = z.output<typeof sendMessageSchema>;

export type AttachmentKind = "IMAGE" | "FILE";

export interface AttachmentDto {
  id: string;
  kind: AttachmentKind;
  /** Server-relative URL, e.g. `/uploads/attachments/<random>.webp`. */
  url: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Only set for images. */
  widthPx: number | null;
  heightPx: number | null;
}

/** All reactions with the same emoji on one message, grouped. */
export interface ReactionSummaryDto {
  emoji: string;
  count: number;
  /** Who reacted, in the order they reacted. */
  userIds: string[];
}

export interface MessageDto {
  id: string;
  conversationId: string;
  content: string;
  createdAt: string;
  editedAt: string | null;
  sender: PublicUserDto;
  attachments: AttachmentDto[];
  /** Ordered by when each emoji was first used on this message. */
  reactions: ReactionSummaryDto[];
  clientMessageId?: string;
}
