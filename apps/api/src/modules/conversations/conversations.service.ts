import type { ConversationDto, CreateConversationInput } from '@chat/shared';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { uniq } from 'es-toolkit';
import { messageInclude, publicUserSelect, toMessageDto } from '../../common/mappers.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

const conversationInclude = {
  members: { include: { user: { select: publicUserSelect } } },
  messages: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    include: messageInclude,
  },
} satisfies Prisma.ConversationInclude;

type ConversationWithRelations = Prisma.ConversationGetPayload<{
  include: typeof conversationInclude;
}>;

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async assertMember(userId: string, conversationId: string) {
    const member = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!member) throw new ForbiddenException('Not a member of this conversation');
    return member;
  }

  async list(userId: string): Promise<ConversationDto[]> {
    const conversations = await this.prisma.conversation.findMany({
      where: { members: { some: { userId } } },
      include: conversationInclude,
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 100,
    });
    return Promise.all(conversations.map((c) => this.toDto(c, userId)));
  }

  async get(userId: string, conversationId: string): Promise<ConversationDto> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, members: { some: { userId } } },
      include: conversationInclude,
    });
    if (!conversation) throw new NotFoundException();
    return this.toDto(conversation, userId);
  }

  async create(userId: string, input: CreateConversationInput): Promise<ConversationDto> {
    const memberIds =
      input.type === 'DIRECT' ? uniq([userId, input.userId]) : uniq([userId, ...input.memberIds]);

    if (input.type === 'DIRECT' && memberIds.length !== 2) {
      throw new BadRequestException('Cannot start a direct chat with yourself');
    }
    const found = await this.prisma.user.count({ where: { id: { in: memberIds } } });
    if (found !== memberIds.length) throw new BadRequestException('Unknown user(s)');

    let conversation: ConversationWithRelations;
    if (input.type === 'DIRECT') {
      const directKey = memberIds.toSorted().join(':');
      conversation = await this.prisma.conversation.upsert({
        where: { directKey },
        update: {},
        create: {
          type: 'DIRECT',
          directKey,
          members: { create: memberIds.map((id) => ({ userId: id })) },
        },
        include: conversationInclude,
      });
    } else {
      conversation = await this.prisma.conversation.create({
        data: {
          type: 'GROUP',
          name: input.name,
          members: {
            create: memberIds.map((id) => ({
              userId: id,
              role: id === userId ? 'OWNER' : 'MEMBER',
            })),
          },
        },
        include: conversationInclude,
      });
    }

    this.realtime.joinConversation(memberIds, conversation.id);
    return this.toDto(conversation, userId);
  }

  async markRead(userId: string, conversationId: string): Promise<void> {
    const at = new Date();
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: at },
    });
    this.realtime
      .toConversation(conversationId)
      .emit('conversation:read', { conversationId, userId, at: at.toISOString() });
  }

  private async toDto(c: ConversationWithRelations, meId: string): Promise<ConversationDto> {
    const me = c.members.find((m) => m.userId === meId);
    const others = c.members.filter((m) => m.userId !== meId).map((m) => m.user);
    const lastMessage = c.messages[0];

    const unreadCount = await this.prisma.message.count({
      where: {
        conversationId: c.id,
        senderId: { not: meId },
        deletedAt: null,
        ...(me?.lastReadAt ? { createdAt: { gt: me.lastReadAt } } : {}),
      },
    });

    return {
      id: c.id,
      type: c.type,
      title:
        c.type === 'GROUP'
          ? (c.name ?? 'Group')
          : (others[0]?.displayName ?? me?.user.displayName ?? 'Unknown'),
      avatarUrl: c.type === 'DIRECT' ? (others[0]?.avatarUrl ?? null) : null,
      members: c.members.map((m) => m.user),
      lastMessage: lastMessage ? toMessageDto(lastMessage) : null,
      lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
      unreadCount,
    };
  }
}
