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
    const unreadCounts = await this.countUnreadMessages(
      userId,
      conversations.map((conversation) => conversation.id),
    );
    return conversations.map((conversation) =>
      this.toConversationDto(conversation, userId, unreadCounts.get(conversation.id) ?? 0),
    );
  }

  async getForUser(userId: string, conversationId: string): Promise<ConversationDto> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, members: { some: { userId } } },
      include: conversationWithMembersAndLatestMessageInclude,
    });
    if (!conversation) throw new NotFoundException();
    const unreadCounts = await this.countUnreadMessages(userId, [conversation.id]);
    return this.toConversationDto(conversation, userId, unreadCounts.get(conversation.id) ?? 0);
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
    // A brand-new conversation has no messages, so skip the extra query.
    const unreadCounts =
      conversation.messages.length > 0
        ? await this.countUnreadMessages(creatorId, [conversation.id])
        : new Map<string, number>();
    return this.toConversationDto(conversation, creatorId, unreadCounts.get(conversation.id) ?? 0);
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

  /**
   * Unread messages per conversation for one user, in a single query: messages from other
   * people sent after the user's `lastReadAt`. Conversations with none are left out.
   */
  private async countUnreadMessages(
    userId: string,
    conversationIds: string[],
  ): Promise<Map<string, number>> {
    if (conversationIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ conversationId: string; unreadCount: number }[]>`
      SELECT m."conversationId", COUNT(*)::int AS "unreadCount"
      FROM messages m
      JOIN conversation_members cm
        ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}::uuid
      WHERE m."conversationId" = ANY(${conversationIds}::uuid[])
        AND m."senderId" <> ${userId}::uuid
        AND m."deletedAt" IS NULL
        AND (cm."lastReadAt" IS NULL OR m."createdAt" > cm."lastReadAt")
      GROUP BY m."conversationId"
    `;
    return new Map(rows.map((row) => [row.conversationId, row.unreadCount]));
  }

  private toConversationDto(
    conversation: ConversationWithMembersAndLatestMessage,
    currentUserId: string,
    unreadCount: number,
  ): ConversationDto {
    const currentMembership = conversation.members.find(
      (member) => member.userId === currentUserId,
    );
    const otherMembers = conversation.members
      .filter((member) => member.userId !== currentUserId)
      .map((member) => member.user);
    const otherParticipant = otherMembers[0];
    const latestMessage = conversation.messages[0];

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
