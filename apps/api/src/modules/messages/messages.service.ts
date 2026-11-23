import type { CursorPage, CursorQuery, MessageDto, SendMessageInput } from '@chat/shared';
import { Injectable } from '@nestjs/common';
import { decodeCursor, encodeCursor } from '../../common/cursor.js';
import { messageInclude, toMessageDto } from '../../common/mappers.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Newest first. Pass `nextCursor` back to load older messages. */
  async list(
    userId: string,
    conversationId: string,
    { cursor, limit }: CursorQuery,
  ): Promise<CursorPage<MessageDto>> {
    await this.conversations.assertMember(userId, conversationId);
    const after = cursor ? decodeCursor(cursor) : undefined;

    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        ...(after && {
          OR: [
            { createdAt: { lt: after.createdAt } },
            { createdAt: after.createdAt, id: { lt: after.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: messageInclude,
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    return {
      items: items.map((m) => toMessageDto(m)),
      nextCursor: hasMore && last ? encodeCursor(last) : null,
    };
  }

  /** Persists a message and broadcasts it to everyone in the conversation room. */
  async send(userId: string, conversationId: string, input: SendMessageInput): Promise<MessageDto> {
    await this.conversations.assertMember(userId, conversationId);
    const now = new Date();

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: { conversationId, senderId: userId, content: input.content, createdAt: now },
        include: messageInclude,
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      }),
      this.prisma.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadAt: now },
      }),
    ]);

    const dto = toMessageDto(message, input.clientId);
    this.realtime.toConversation(conversationId).emit('message:new', dto);
    return dto;
  }
}
