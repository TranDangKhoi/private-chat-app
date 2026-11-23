import {
  type ClientToServerEvents,
  type MessageDto,
  type ServerToClientEvents,
  sendMessageSchema,
} from '@chat/shared';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { z } from 'zod';
import type { AccessTokenPayload } from '../../common/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import {
  type ChatServer,
  conversationRoom,
  RealtimeService,
  type SocketData,
  userRoom,
} from '../realtime/realtime.service.js';

type ChatSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type AckResult<T> = { ok: true; data: T } | { ok: false; error: string };

const sendPayloadSchema = sendMessageSchema.extend({ conversationId: z.uuid() });
const typingPayloadSchema = z.object({ conversationId: z.uuid(), isTyping: z.boolean() });
const readPayloadSchema = z.object({ conversationId: z.uuid() });

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Unexpected error');

@WebSocketGateway()
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);
  /** userId -> number of open sockets (in-memory; use Redis when running >1 instance). */
  private readonly online = new Map<string, number>();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
  ) {}

  /** Authenticate in middleware so no event is handled before the user is known. */
  afterInit(server: ChatServer) {
    this.realtime.attach(server);
    server.use((socket, next) => {
      const token: unknown = socket.handshake.auth.token;
      if (typeof token !== 'string') return next(new Error('Unauthorized'));
      this.jwt
        .verifyAsync<AccessTokenPayload>(token)
        .then((payload) => {
          socket.data.user = { id: payload.sub, username: payload.username };
          next();
        })
        .catch(() => next(new Error('Unauthorized')));
    });
  }

  async handleConnection(socket: ChatSocket) {
    const { id: userId } = socket.data.user;
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId },
      select: { conversationId: true },
    });
    const rooms = memberships.map((m) => conversationRoom(m.conversationId));
    await socket.join([userRoom(userId), ...rooms]);

    const count = (this.online.get(userId) ?? 0) + 1;
    this.online.set(userId, count);
    if (count === 1 && rooms.length > 0) {
      socket.to(rooms).emit('presence:update', { userId, online: true });
    }
    this.logger.debug(`connected ${socket.data.user.username} (${socket.id})`);
  }

  handleDisconnect(socket: ChatSocket) {
    const userId = socket.data.user?.id;
    if (!userId) return;
    const count = (this.online.get(userId) ?? 1) - 1;
    if (count > 0) {
      this.online.set(userId, count);
      return;
    }
    this.online.delete(userId);
    const rooms = [...socket.rooms].filter((r) => r.startsWith('conv:'));
    if (rooms.length > 0) socket.to(rooms).emit('presence:update', { userId, online: false });
  }

  /** The return value is delivered to the client's ack callback. */
  @SubscribeMessage('message:send')
  async onSend(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<AckResult<MessageDto>> {
    const parsed = sendPayloadSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: z.prettifyError(parsed.error) };
    const { conversationId, ...input } = parsed.data;
    try {
      const data = await this.messages.send(socket.data.user.id, conversationId, input);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  @SubscribeMessage('typing:set')
  onTyping(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    const parsed = typingPayloadSchema.safeParse(body);
    if (!parsed.success) return;
    const { conversationId, isTyping } = parsed.data;
    // Only relay to rooms this socket actually joined (i.e. conversations it belongs to).
    if (!socket.rooms.has(conversationRoom(conversationId))) return;
    socket
      .to(conversationRoom(conversationId))
      .emit('typing:update', { conversationId, userId: socket.data.user.id, isTyping });
  }

  @SubscribeMessage('conversation:read')
  async onRead(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    const parsed = readPayloadSchema.safeParse(body);
    if (!parsed.success) return;
    const { conversationId } = parsed.data;
    if (!socket.rooms.has(conversationRoom(conversationId))) return;
    await this.conversations.markRead(socket.data.user.id, conversationId);
  }
}
