import { z } from 'zod';
import type { PublicUser } from './user.js';

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  /** Client-generated id so the sender can reconcile optimistic messages. */
  clientId: z.string().max(64).optional(),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export interface MessageDto {
  id: string;
  conversationId: string;
  content: string;
  createdAt: string;
  editedAt: string | null;
  sender: PublicUser;
  clientId?: string;
}
