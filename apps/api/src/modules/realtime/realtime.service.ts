import type { ClientToServerEvents, ServerToClientEvents } from "@chat/shared";
import { Injectable } from "@nestjs/common";
import type { Server } from "socket.io";

/** Data attached to each socket after it authenticates. */
export interface SocketData {
  user: { id: string; username: string };
}

export type ChatServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

/** Every socket of a user joins this room, so we can reach all of that user's devices. */
export const getUserRoomName = (userId: string) => `user:${userId}`;

export const CONVERSATION_ROOM_PREFIX = "conversation:";
/** Every member's sockets join this room, so we can broadcast to a whole conversation. */
export const getConversationRoomName = (conversationId: string) =>
  `${CONVERSATION_ROOM_PREFIX}${conversationId}`;

/**
 * Thin, typed facade over the socket.io server so HTTP services can push events
 * without depending on the gateway (avoids circular module imports).
 */
@Injectable()
export class RealtimeService {
  private server?: ChatServer;

  attachServer(server: ChatServer) {
    this.server = server;
  }

  toConversation(conversationId: string) {
    return this.getServer().to(getConversationRoomName(conversationId));
  }

  /** Make every connected socket of these users join a conversation room. */
  joinConversation(userIds: string[], conversationId: string) {
    this.getServer()
      .in(userIds.map(getUserRoomName))
      .socketsJoin(getConversationRoomName(conversationId));
  }

  private getServer(): ChatServer {
    if (!this.server) throw new Error("Socket server not initialised yet");
    return this.server;
  }
}
