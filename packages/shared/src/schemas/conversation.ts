import { z } from "zod";
import type { MessageDto } from "./message.js";
import type { PublicUserDto } from "./user.js";

export const createConversationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("DIRECT"),
    userId: z.string().min(1),
  }),
  z.object({
    type: z.literal("GROUP"),
    name: z.string().trim().min(1).max(64),
    memberIds: z.array(z.string().min(1)).min(1).max(100),
  }),
]);
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export type ConversationType = "DIRECT" | "GROUP";

export interface ConversationDto {
  id: string;
  type: ConversationType;
  /** Group name, or the other participant's display name for direct chats. */
  title: string;
  avatarUrl: string | null;
  members: PublicUserDto[];
  lastMessage: MessageDto | null;
  lastMessageAt: string | null;
  unreadCount: number;
}
