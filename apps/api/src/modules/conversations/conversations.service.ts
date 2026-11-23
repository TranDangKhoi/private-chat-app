import type { ConversationDto, CreateConversationInput } from "@chat/shared";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { uniq } from "es-toolkit";
import { messageDetailsInclude, publicUserSelect, toMessageDto } from "../../common/mappers.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { RealtimeService } from "../realtime/realtime.service.js";

const MAX_CONVERSATIONS_IN_LIST = 100;

/** Loads members (with public profiles) and only the latest message of a conversation. */
const conversationWithMembersAndLatestMessageInclude = {
  members: { include: { user: { select: publicUserSelect } } },
  messages: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
    include: messageDetailsInclude,
  },
} satisfies Prisma.ConversationInclude;

type ConversationWithMembersAndLatestMessage = Prisma.ConversationGetPayload<{
  include: typeof conversationWithMembersAndLatestMessageInclude;
}>;

/** One stable key per pair of users, so two people can only ever have one direct chat. */
const buildDirectChatKey = (userIds: string[]) => userIds.toSorted().join(":");

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeService: RealtimeService,
  ) {}

  /** Throws 403 unless the user belongs to the conversation. */
  async assertIsMember(userId: string, conversationId: string) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!membership) throw new ForbiddenException("Not a member of this conversation");
    return membership;
  }

  async listForUser(userId: string): Promise<ConversationDto[]> {
    const conversations = await this.prisma.conversation.findMany({
      where: { members: { some: { userId } } },
      include: conversationWithMembersAndLatestMessageInclude,
      orderBy: [{ lastMessageAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: MAX_CONVERSATIONS_IN_LIST,
    });
    return Promise.all(
      conversations.map((conversation) => this.toConversationDto(conversation, userId)),
    );
  }

  async getForUser(userId: string, conversationId: string): Promise<ConversationDto> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, members: { some: { userId } } },
      include: conversationWithMembersAndLatestMessageInclude,
    });
    if (!conversation) throw new NotFoundException();
    return this.toConversationDto(conversation, userId);
  }

  async create(creatorId: string, input: CreateConversationInput): Promise<ConversationDto> {
    const memberIds =
      input.type === "DIRECT"
        ? uniq([creatorId, input.userId])
        : uniq([creatorId, ...input.memberIds]);

    if (input.type === "DIRECT" && memberIds.length !== 2) {
      throw new BadRequestException("Cannot start a direct chat with yourself");
    }
    const existingUserCount = await this.prisma.user.count({ where: { id: { in: memberIds } } });
    if (existingUserCount !== memberIds.length) throw new BadRequestException("Unknown user(s)");

    const conversation =
      input.type === "DIRECT"
        ? await this.findOrCreateDirectChat(memberIds)
        : await this.prisma.conversation.create({
            data: {
              type: "GROUP",
              name: input.name,
              members: {
                create: memberIds.map((memberId) => ({
                  userId: memberId,
                  role: memberId === creatorId ? "OWNER" : "MEMBER",
                })),
              },
            },
            include: conversationWithMembersAndLatestMessageInclude,
          });

    this.realtimeService.joinConversation(memberIds, conversation.id);
    return this.toConversationDto(conversation, creatorId);
  }

  async markAsRead(userId: string, conversationId: string): Promise<void> {
    const readAt = new Date();
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: readAt },
    });
    this.realtimeService
      .toConversation(conversationId)
      .emit("conversation:read", { conversationId, userId, readAt: readAt.toISOString() });
  }

  /** Returns the existing direct chat between these two users, or creates it. */
  private findOrCreateDirectChat(memberIds: string[]) {
    const directKey = buildDirectChatKey(memberIds);
    return this.prisma.conversation.upsert({
      where: { directKey },
      update: {},
      create: {
        type: "DIRECT",
        directKey,
        members: { create: memberIds.map((memberId) => ({ userId: memberId })) },
      },
      include: conversationWithMembersAndLatestMessageInclude,
    });
  }

  private async toConversationDto(
    conversation: ConversationWithMembersAndLatestMessage,
    currentUserId: string,
  ): Promise<ConversationDto> {
    const currentMembership = conversation.members.find(
      (member) => member.userId === currentUserId,
    );
    const otherMembers = conversation.members
      .filter((member) => member.userId !== currentUserId)
      .map((member) => member.user);
    const otherParticipant = otherMembers[0];
    const latestMessage = conversation.messages[0];

    const unreadCount = await this.prisma.message.count({
      where: {
        conversationId: conversation.id,
        senderId: { not: currentUserId },
        deletedAt: null,
        ...(currentMembership?.lastReadAt
          ? { createdAt: { gt: currentMembership.lastReadAt } }
          : {}),
      },
    });

    const isGroup = conversation.type === "GROUP";
    return {
      id: conversation.id,
      type: conversation.type,
      title: isGroup
        ? (conversation.name ?? "Group")
        : (otherParticipant?.displayName ?? currentMembership?.user.displayName ?? "Unknown"),
      avatarUrl: isGroup ? null : (otherParticipant?.avatarUrl ?? null),
      members: conversation.members.map((member) => member.user),
      lastMessage: latestMessage ? toMessageDto(latestMessage) : null,
      lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
      unreadCount,
    };
  }
}
