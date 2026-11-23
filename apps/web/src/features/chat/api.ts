import type {
  ConversationDto,
  CreateConversationInput,
  CursorPage,
  MessageDto,
  PublicUser,
} from '@chat/shared';
import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

export const chatKeys = {
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversations', id] as const,
  messages: (id: string) => ['messages', id] as const,
  userSearch: (q: string) => ['users', 'search', q] as const,
};

export const conversationsQuery = () =>
  queryOptions({
    queryKey: chatKeys.conversations,
    queryFn: ({ signal }) => api<ConversationDto[]>('/conversations', { signal }),
  });

export const conversationQuery = (id: string) =>
  queryOptions({
    queryKey: chatKeys.conversation(id),
    queryFn: ({ signal }) => api<ConversationDto>(`/conversations/${id}`, { signal }),
  });

export const messagesQuery = (conversationId: string) =>
  infiniteQueryOptions({
    queryKey: chatKeys.messages(conversationId),
    queryFn: ({ pageParam, signal }) =>
      api<CursorPage<MessageDto>>(`/conversations/${conversationId}/messages`, {
        query: { cursor: pageParam, limit: 40 },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: Infinity, // kept fresh by socket events
  });

export const userSearchQuery = (q: string) =>
  queryOptions({
    queryKey: chatKeys.userSearch(q),
    queryFn: ({ signal }) => api<PublicUser[]>('/users/search', { query: { q }, signal }),
    enabled: q.trim().length > 0,
    staleTime: 60_000,
  });

export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConversationInput) =>
      api<ConversationDto>('/conversations', { method: 'POST', body: input }),
    onSuccess: (conversation) => {
      qc.setQueryData(chatKeys.conversation(conversation.id), conversation);
      void qc.invalidateQueries({ queryKey: chatKeys.conversations, exact: true });
    },
  });
}

/**
 * Applies an incoming/sent message to the cache: dedupes by id, prepends it to the newest
 * page and moves the conversation to the top of the list.
 */
export function applyIncomingMessage(
  qc: QueryClient,
  message: MessageDto,
  opts: { meId: string | undefined; activeConversationId: string | undefined },
) {
  qc.setQueryData<InfiniteData<CursorPage<MessageDto>>>(
    chatKeys.messages(message.conversationId),
    (data) => {
      if (!data) return data;
      if (data.pages.some((p) => p.items.some((m) => m.id === message.id))) return data;
      const [first, ...rest] = data.pages;
      if (!first) return data;
      return { ...data, pages: [{ ...first, items: [message, ...first.items] }, ...rest] };
    },
  );

  const list = qc.getQueryData<ConversationDto[]>(chatKeys.conversations);
  const existing = list?.find((c) => c.id === message.conversationId);
  if (!list || !existing) {
    // A conversation we have not loaded yet (e.g. someone just started a DM with us).
    void qc.invalidateQueries({ queryKey: chatKeys.conversations, exact: true });
    return;
  }
  if (existing.lastMessage?.id === message.id) return;

  const isUnread =
    message.sender.id !== opts.meId && message.conversationId !== opts.activeConversationId;
  const updated: ConversationDto = {
    ...existing,
    lastMessage: message,
    lastMessageAt: message.createdAt,
    unreadCount: isUnread ? existing.unreadCount + 1 : existing.unreadCount,
  };
  qc.setQueryData<ConversationDto[]>(chatKeys.conversations, [
    updated,
    ...list.filter((c) => c.id !== message.conversationId),
  ]);
}

export function clearUnread(qc: QueryClient, conversationId: string) {
  qc.setQueryData<ConversationDto[]>(chatKeys.conversations, (list) =>
    list?.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
  );
}
