import type { ClientToServerEvents, ServerToClientEvents } from '@chat/shared';
import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export interface SocketData {
  user: { id: string; username: string };
}

export type ChatServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

export const userRoom = (userId: string) => `user:${userId}`;
export const conversationRoom = (conversationId: string) => `conv:${conversationId}`;

/**
 * Thin, typed facade over the socket.io server so HTTP services can push events
 * without depending on the gateway (avoids circular module imports).
 */
@Injectable()
export class RealtimeService {
  private server?: ChatServer;

  attach(server: ChatServer) {
    this.server = server;
  }

  toConversation(conversationId: string) {
    return this.requireServer().to(conversationRoom(conversationId));
  }

  /** Make every connected socket of these users join a conversation room. */
  joinConversation(userIds: string[], conversationId: string) {
    this.requireServer().in(userIds.map(userRoom)).socketsJoin(conversationRoom(conversationId));
  }

  private requireServer(): ChatServer {
    if (!this.server) throw new Error('Socket server not initialised yet');
    return this.server;
  }
}
