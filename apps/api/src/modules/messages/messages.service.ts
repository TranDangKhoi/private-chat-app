import type {
  CursorPage,
  CursorQuery,
  MessageDto,
  ReactionUpdatePayload,
  SendMessageData,
  ToggleReactionInput,
} from "@chat/shared";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { decodeCursor, encodeCursor } from "../../common/cursor.js";
import {
  messageDetailsInclude,
  reactionSelect,
  toMessageDto,
  toReactionSummaries,
} from "../../common/mappers.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { ConversationsService } from "../conversations/conversations.service.js";
import { RealtimeService } from "../realtime/realtime.service.js";

const MAX_DISTINCT_EMOJIS_PER_MESSAGE = 20;

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversationsService: ConversationsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  /** Newest first. Pass `nextCursor` back to load older messages. */
  async listPage(
    userId: string,
    conversationId: string,
    { cursor, limit }: CursorQuery,
  ): Promise<CursorPage<MessageDto>> {
    await this.conversationsService.assertIsMember(userId, conversationId);
    const olderThan = cursor ? decodeCursor(cursor) : undefined;

    // Fetch one extra row to know whether another (older) page exists.
    const messages = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        ...(olderThan && {
          OR: [
            { createdAt: { lt: olderThan.createdAt } },
            { createdAt: olderThan.createdAt, id: { lt: olderThan.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      include: messageDetailsInclude,
    });

    const hasOlderMessages = messages.length > limit;
    const pageMessages = hasOlderMessages ? messages.slice(0, limit) : messages;
    const oldestMessageOnPage = pageMessages.at(-1);
    return {
      items: pageMessages.map((message) => toMessageDto(message)),
      nextCursor:
        hasOlderMessages && oldestMessageOnPage ? encodeCursor(oldestMessageOnPage) : null,
    };
  }

  /**
   * Persists a message (linking any uploaded attachments) and broadcasts it to everyone
   * in the conversation room. `input` must already be validated by `sendMessageSchema`.
   */
  async send(
    senderId: string,
    conversationId: string,
    input: SendMessageData,
  ): Promise<MessageDto> {
    await this.conversationsService.assertIsMember(senderId, conversationId);
    const sentAt = new Date();
    const { attachmentIds } = input;

    const createdMessage = await this.prisma.$transaction(async (transaction) => {
      const message = await transaction.message.create({
        data: { conversationId, senderId, content: input.content, createdAt: sentAt },
      });

      if (attachmentIds.length > 0) {
        // Only link attachments this user uploaded and hasn't used in another message yet.
        const linked = await transaction.messageAttachment.updateMany({
          where: { id: { in: attachmentIds }, uploaderId: senderId, messageId: null },
          data: { messageId: message.id },
        });
        if (linked.count !== attachmentIds.length) {
          // Throwing rolls back the whole transaction, including the message.
          throw new BadRequestException("Some attachments are invalid or were already sent");
        }
        // Keep the order the sender attached them in (uploads finish in random order).
        await Promise.all(
          attachmentIds.map((attachmentId, position) =>
            transaction.messageAttachment.update({
              where: { id: attachmentId },
              data: { position },
            }),
          ),
        );
      }

      await transaction.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: sentAt },
      });
      // Sending a message implies the sender has read everything before it.
      await transaction.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId: senderId } },
        data: { lastReadAt: sentAt },
      });

      return transaction.message.findUniqueOrThrow({
        where: { id: message.id },
        include: messageDetailsInclude,
      });
    });

    const messageDto = toMessageDto(createdMessage, input.clientMessageId);
    this.realtimeService.toConversation(conversationId).emit("message:new", messageDto);
    return messageDto;
  }

  /**
   * Adds the user's reaction, or removes it if they already reacted with that emoji.
   * Broadcasts the message's complete new reaction list to the conversation.
   */
  async toggleReaction(
    userId: string,
    { messageId, emoji }: ToggleReactionInput,
  ): Promise<ReactionUpdatePayload> {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, deletedAt: null },
      select: { conversationId: true },
    });
    if (!message) throw new NotFoundException("Message not found");
    await this.conversationsService.assertIsMember(userId, message.conversationId);

    const reactionKey = { messageId_userId_emoji: { messageId, userId, emoji } };
    const existingReaction = await this.prisma.messageReaction.findUnique({ where: reactionKey });

    if (existingReaction) {
      await this.prisma.messageReaction.delete({ where: reactionKey });
    } else {
      await this.assertCanAddEmoji(messageId, emoji);
      await this.prisma.messageReaction.create({ data: { messageId, userId, emoji } });
    }

    const reactions = await this.prisma.messageReaction.findMany({
      where: { messageId },
      select: reactionSelect,
      orderBy: { createdAt: "asc" },
    });
    const update: ReactionUpdatePayload = {
      conversationId: message.conversationId,
      messageId,
      reactions: toReactionSummaries(reactions),
    };
    this.realtimeService.toConversation(message.conversationId).emit("reaction:update", update);
    return update;
  }

  /** Caps how many different emojis one message can collect, to keep the UI readable. */
  private async assertCanAddEmoji(messageId: string, emoji: string) {
    const distinctEmojis = await this.prisma.messageReaction.findMany({
      where: { messageId },
      distinct: ["emoji"],
      select: { emoji: true },
    });
    const isNewEmojiForMessage = !distinctEmojis.some((reaction) => reaction.emoji === emoji);
    if (isNewEmojiForMessage && distinctEmojis.length >= MAX_DISTINCT_EMOJIS_PER_MESSAGE) {
      throw new BadRequestException(
        `A message can have at most ${MAX_DISTINCT_EMOJIS_PER_MESSAGE} different reactions`,
      );
    }
  }
}
