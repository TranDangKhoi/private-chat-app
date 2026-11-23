import type {
  AttachmentDto,
  CurrentUserDto,
  MessageDto,
  PublicUserDto,
  ReactionSummaryDto,
} from "@chat/shared";
import type { MessageAttachment, Prisma, User } from "../generated/prisma/client.js";

/** Prisma `select` for the user fields that are safe to show to other users. */
export const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

/** Prisma `select` for the reaction fields needed to build reaction summaries. */
export const reactionSelect = {
  emoji: true,
  userId: true,
  createdAt: true,
} satisfies Prisma.MessageReactionSelect;

/** Prisma `include` that loads everything needed to show a message. */
export const messageDetailsInclude = {
  sender: { select: publicUserSelect },
  attachments: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
  reactions: { select: reactionSelect, orderBy: { createdAt: "asc" } },
} satisfies Prisma.MessageInclude;

type MessageWithDetails = Prisma.MessageGetPayload<{ include: typeof messageDetailsInclude }>;
type ReactionRow = Prisma.MessageReactionGetPayload<{ select: typeof reactionSelect }>;

export const toPublicUserDto = (user: PublicUserDto): PublicUserDto => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  avatarUrl: user.avatarUrl,
});

/** The signed-in user's own profile. Never includes the password hash. */
export const toCurrentUserDto = (user: User): CurrentUserDto => ({
  id: user.id,
  email: user.email,
  username: user.username,
  displayName: user.displayName,
  avatarUrl: user.avatarUrl,
  createdAt: user.createdAt.toISOString(),
});

export const toAttachmentDto = (attachment: MessageAttachment): AttachmentDto => ({
  id: attachment.id,
  kind: attachment.kind,
  url: attachment.url,
  originalFileName: attachment.originalFileName,
  mimeType: attachment.mimeType,
  sizeBytes: attachment.sizeBytes,
  widthPx: attachment.widthPx,
  heightPx: attachment.heightPx,
});

/**
 * Groups individual reactions by emoji. `reactions` must be sorted oldest first, so each
 * emoji keeps the position where it was first used and each user list stays in order.
 */
export const toReactionSummaries = (reactions: ReactionRow[]): ReactionSummaryDto[] => {
  const summaryByEmoji = new Map<string, ReactionSummaryDto>();
  for (const reaction of reactions) {
    const summary = summaryByEmoji.get(reaction.emoji) ?? {
      emoji: reaction.emoji,
      count: 0,
      userIds: [],
    };
    summary.count += 1;
    summary.userIds.push(reaction.userId);
    summaryByEmoji.set(reaction.emoji, summary);
  }
  return [...summaryByEmoji.values()];
};

export const toMessageDto = (
  message: MessageWithDetails,
  clientMessageId?: string,
): MessageDto => ({
  id: message.id,
  conversationId: message.conversationId,
  content: message.content,
  createdAt: message.createdAt.toISOString(),
  editedAt: message.editedAt?.toISOString() ?? null,
  sender: toPublicUserDto(message.sender),
  attachments: message.attachments.map(toAttachmentDto),
  reactions: toReactionSummaries(message.reactions),
  ...(clientMessageId ? { clientMessageId } : {}),
});
