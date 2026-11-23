import type { MessageDto } from './schemas/message.js';
import type { SendMessageInput } from './schemas/message.js';

export type Ack<T> = (res: { ok: true; data: T } | { ok: false; error: string }) => void;

/** Events the server emits to clients. */
export interface ServerToClientEvents {
  'message:new': (message: MessageDto) => void;
  'typing:update': (payload: { conversationId: string; userId: string; isTyping: boolean }) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  'conversation:read': (payload: { conversationId: string; userId: string; at: string }) => void;
}

/** Events clients emit to the server. */
export interface ClientToServerEvents {
  'message:send': (
    payload: SendMessageInput & { conversationId: string },
    ack: Ack<MessageDto>,
  ) => void;
  'typing:set': (payload: { conversationId: string; isTyping: boolean }) => void;
  'conversation:read': (payload: { conversationId: string }) => void;
}

export const SOCKET_EVENTS = {
  messageNew: 'message:new',
  messageSend: 'message:send',
  typingSet: 'typing:set',
  typingUpdate: 'typing:update',
  presenceUpdate: 'presence:update',
  conversationRead: 'conversation:read',
} as const;
