import {
  type AckResponse,
  type ClientToServerEvents,
  hasTextOrAttachments,
  type MessageDto,
  type ReactionUpdatePayload,
  type ServerToClientEvents,
  sendMessageFieldsSchema,
  toggleReactionSchema,
} from "@chat/shared";
import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from "@nestjs/websockets";
import type { Socket } from "socket.io";
import { z } from "zod";
import type { AccessTokenPayload } from "../../common/authenticated-user.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { ConversationsService } from "../conversations/conversations.service.js";
import { MessagesService } from "../messages/messages.service.js";
import {
  type ChatServer,
  CONVERSATION_ROOM_PREFIX,
  getConversationRoomName,
  getUserRoomName,
  RealtimeService,
  type SocketData,
} from "../realtime/realtime.service.js";

type ChatSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

const sendMessagePayloadSchema = sendMessageFieldsSchema
  .extend({ conversationId: z.uuid() })
  .refine(hasTextOrAttachments, { message: "A message needs text or at least one attachment" });
const setTypingPayloadSchema = z.object({ conversationId: z.uuid(), isTyping: z.boolean() });
const markReadPayloadSchema = z.object({ conversationId: z.uuid() });

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Unexpected error";

@WebSocketGateway()
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);
  /** userId -> number of open sockets (in-memory; use Redis when running >1 instance). */
  private readonly openSocketCountByUserId = new Map<string, number>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtimeService: RealtimeService,
    private readonly conversationsService: ConversationsService,
    private readonly messagesService: MessagesService,
  ) {}

  /**
   * Runs before a connection is accepted: authenticates the user and joins their rooms.
   * Doing both here (not in `handleConnection`) means that by the time the client sees
   * "connected", it is already in every room and can't miss a message.
   */
  afterInit(server: ChatServer) {
    this.realtimeService.attachServer(server);
    server.use((socket, next) => {
      this.authenticateAndJoinRooms(socket)
        .then(() => next())
        .catch(() => next(new Error("Unauthorized")));
    });
  }

  private async authenticateAndJoinRooms(socket: ChatSocket) {
    const accessToken: unknown = socket.handshake.auth.token;
    if (typeof accessToken !== "string") throw new Error("Missing access token");
    const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(accessToken);
    socket.data.user = { id: payload.sub, username: payload.username };

    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId: payload.sub },
      select: { conversationId: true },
    });
    await socket.join([
      getUserRoomName(payload.sub),
      ...memberships.map((membership) => getConversationRoomName(membership.conversationId)),
    ]);
  }

  handleConnection(socket: ChatSocket) {
    const { id: userId } = socket.data.user;
    const conversationRooms = [...socket.rooms].filter((roomName) =>
      roomName.startsWith(CONVERSATION_ROOM_PREFIX),
    );

    const openSocketCount = (this.openSocketCountByUserId.get(userId) ?? 0) + 1;
    this.openSocketCountByUserId.set(userId, openSocketCount);
    const isFirstSocketOfUser = openSocketCount === 1;
    if (isFirstSocketOfUser && conversationRooms.length > 0) {
      socket.to(conversationRooms).emit("presence:update", { userId, isOnline: true });
    }
    this.logger.debug(`connected ${socket.data.user.username} (${socket.id})`);
  }

  handleDisconnect(socket: ChatSocket) {
    const userId = socket.data.user?.id;
    if (!userId) return;

    const remainingSocketCount = (this.openSocketCountByUserId.get(userId) ?? 1) - 1;
    if (remainingSocketCount > 0) {
      this.openSocketCountByUserId.set(userId, remainingSocketCount);
      return;
    }

    this.openSocketCountByUserId.delete(userId);
    const conversationRooms = [...socket.rooms].filter((roomName) =>
      roomName.startsWith(CONVERSATION_ROOM_PREFIX),
    );
    if (conversationRooms.length > 0) {
      socket.to(conversationRooms).emit("presence:update", { userId, isOnline: false });
    }
  }

  /** The return value is delivered to the client's acknowledgement callback. */
  @SubscribeMessage("message:send")
  async handleSendMessage(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<AckResponse<MessageDto>> {
    const validation = sendMessagePayloadSchema.safeParse(payload);
    if (!validation.success) return { ok: false, error: z.prettifyError(validation.error) };

    const { conversationId, ...messageInput } = validation.data;
    try {
      const sentMessage = await this.messagesService.send(
        socket.data.user.id,
        conversationId,
        messageInput,
      );
      return { ok: true, data: sentMessage };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  }

  @SubscribeMessage("reaction:toggle")
  async handleToggleReaction(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<AckResponse<ReactionUpdatePayload>> {
    const validation = toggleReactionSchema.safeParse(payload);
    if (!validation.success) return { ok: false, error: z.prettifyError(validation.error) };

    try {
      const update = await this.messagesService.toggleReaction(
        socket.data.user.id,
        validation.data,
      );
      return { ok: true, data: update };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  }

  @SubscribeMessage("typing:set")
  handleSetTyping(@ConnectedSocket() socket: ChatSocket, @MessageBody() payload: unknown) {
    const validation = setTypingPayloadSchema.safeParse(payload);
    if (!validation.success) return;

    const { conversationId, isTyping } = validation.data;
    const conversationRoom = getConversationRoomName(conversationId);
    // Only relay to rooms this socket actually joined (i.e. conversations it belongs to).
    if (!socket.rooms.has(conversationRoom)) return;
    socket
      .to(conversationRoom)
      .emit("typing:update", { conversationId, userId: socket.data.user.id, isTyping });
  }

  @SubscribeMessage("conversation:read")
  async handleMarkAsRead(@ConnectedSocket() socket: ChatSocket, @MessageBody() payload: unknown) {
    const validation = markReadPayloadSchema.safeParse(payload);
    if (!validation.success) return;

    const { conversationId } = validation.data;
    if (!socket.rooms.has(getConversationRoomName(conversationId))) return;
    await this.conversationsService.markAsRead(socket.data.user.id, conversationId);
  }
}
