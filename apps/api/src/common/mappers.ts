import type { MessageDto, PublicUser } from '@chat/shared';
import type { Prisma } from '../generated/prisma/client.js';

export const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

export const messageInclude = {
  sender: { select: publicUserSelect },
} satisfies Prisma.MessageInclude;

type MessageWithSender = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

export const toPublicUser = (u: PublicUser): PublicUser => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  avatarUrl: u.avatarUrl,
});

export const toMessageDto = (m: MessageWithSender, clientId?: string): MessageDto => ({
  id: m.id,
  conversationId: m.conversationId,
  content: m.content,
  createdAt: m.createdAt.toISOString(),
  editedAt: m.editedAt?.toISOString() ?? null,
  sender: toPublicUser(m.sender),
  ...(clientId ? { clientId } : {}),
});
