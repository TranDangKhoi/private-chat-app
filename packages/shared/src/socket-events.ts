import type { MessageDto, ReactionSummaryDto, SendMessageInput } from "./schemas/message.js";
import type { ToggleReactionInput } from "./schemas/reaction.js";

/** What the server sends back through a socket.io acknowledgement callback. */
export type AckResponse<TData> = { ok: true; data: TData } | { ok: false; error: string };
export type AckCallback<TData> = (response: AckResponse<TData>) => void;

export interface ReactionUpdatePayload {
  conversationId: string;
  messageId: string;
  /** The complete, current reactions of the message (not a diff). */
  reactions: ReactionSummaryDto[];
}

/** Events the server emits to clients. */
export interface ServerToClientEvents {
  "message:new": (message: MessageDto) => void;
  "reaction:update": (payload: ReactionUpdatePayload) => void;
  "typing:update": (payload: { conversationId: string; userId: string; isTyping: boolean }) => void;
  "presence:update": (payload: { userId: string; isOnline: boolean }) => void;
  "conversation:read": (payload: {
    conversationId: string;
    userId: string;
    readAt: string;
  }) => void;
}

/** Events clients emit to the server. */
export interface ClientToServerEvents {
  "message:send": (
    payload: SendMessageInput & { conversationId: string },
    acknowledge: AckCallback<MessageDto>,
  ) => void;
  /** Adds the reaction, or removes it if the user already reacted with that emoji. */
  "reaction:toggle": (
    payload: ToggleReactionInput,
    acknowledge: AckCallback<ReactionUpdatePayload>,
  ) => void;
  "typing:set": (payload: { conversationId: string; isTyping: boolean }) => void;
  "conversation:read": (payload: { conversationId: string }) => void;
}
