import type {
  AttachmentDto,
  ConversationDto,
  CreateConversationInput,
  CursorPage,
  MessageDto,
  PublicUserDto,
  ReactionUpdatePayload,
} from "@chat/shared";
import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { apiRequest } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/auth";
import { toggleReactionInSummaries } from "./reaction-summaries";

const MESSAGES_PER_PAGE = 40;
export const SOCKET_REQUEST_TIMEOUT_MS = 10_000;

/** Cache keys for TanStack Query. Keep them in one place so invalidation stays consistent. */
export const chatQueryKeys = {
  conversationList: ["conversations"] as const,
  conversation: (conversationId: string) => ["conversations", conversationId] as const,
  allMessages: ["messages"] as const,
  messages: (conversationId: string) => ["messages", conversationId] as const,
  userSearch: (searchTerm: string) => ["users", "search", searchTerm] as const,
};

type MessagePages = InfiniteData<CursorPage<MessageDto>>;

export const conversationListQuery = () =>
  queryOptions({
    queryKey: chatQueryKeys.conversationList,
    queryFn: ({ signal }) => apiRequest<ConversationDto[]>("/conversations", { signal }),
  });

export const conversationQuery = (conversationId: string) =>
  queryOptions({
    queryKey: chatQueryKeys.conversation(conversationId),
    queryFn: ({ signal }) =>
      apiRequest<ConversationDto>(`/conversations/${conversationId}`, { signal }),
  });

/** Pages of messages, newest first. Each next page holds older messages. */
export const messagesQuery = (conversationId: string) =>
  infiniteQueryOptions({
    queryKey: chatQueryKeys.messages(conversationId),
    queryFn: ({ pageParam: cursor, signal }) =>
      apiRequest<CursorPage<MessageDto>>(`/conversations/${conversationId}/messages`, {
        queryParams: { cursor, limit: MESSAGES_PER_PAGE },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastLoadedPage) => lastLoadedPage.nextCursor ?? undefined,
    staleTime: Infinity, // kept fresh by socket events
  });

export const userSearchQuery = (searchTerm: string) =>
  queryOptions({
    queryKey: chatQueryKeys.userSearch(searchTerm),
    queryFn: ({ signal }) =>
      apiRequest<PublicUserDto[]>("/users/search", {
        queryParams: { search: searchTerm },
        signal,
      }),
    enabled: searchTerm.trim().length > 0,
    staleTime: 60_000,
  });

export function useCreateConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConversationInput) =>
      apiRequest<ConversationDto>("/conversations", { method: "POST", body: input }),
    // Fill the caches from the response, so opening the chat needs no further requests.
    onSuccess: (createdConversation) => {
      queryClient.setQueryData(
        chatQueryKeys.conversation(createdConversation.id),
        createdConversation,
      );
      // Starting a DM that already exists returns that conversation, which is already listed.
      queryClient.setQueryData<ConversationDto[]>(
        chatQueryKeys.conversationList,
        (conversations) =>
          !conversations ||
          conversations.some((conversation) => conversation.id === createdConversation.id)
            ? conversations
            : [createdConversation, ...conversations],
      );
      // A brand-new conversation is empty: no need to fetch its messages.
      if (
        !createdConversation.lastMessage &&
        !queryClient.getQueryData(chatQueryKeys.messages(createdConversation.id))
      ) {
        queryClient.setQueryData<MessagePages>(chatQueryKeys.messages(createdConversation.id), {
          pages: [{ items: [], nextCursor: null }],
          pageParams: [undefined],
        });
      }
    },
  });
}

/**
 * Applies an incoming/sent message to the cache: dedupes by id, prepends it to the newest
 * page and moves the conversation to the top of the list.
 */
export function applyIncomingMessage(
  queryClient: QueryClient,
  message: MessageDto,
  context: { currentUserId: string | undefined; openConversationId: string | undefined },
) {
  queryClient.setQueryData<MessagePages>(
    chatQueryKeys.messages(message.conversationId),
    (messagePages) => {
      if (!messagePages) return messagePages;
      const isAlreadyCached = messagePages.pages.some((page) =>
        page.items.some((cachedMessage) => cachedMessage.id === message.id),
      );
      if (isAlreadyCached) return messagePages;

      const [newestPage, ...olderPages] = messagePages.pages;
      if (!newestPage) return messagePages;
      return {
        ...messagePages,
        pages: [{ ...newestPage, items: [message, ...newestPage.items] }, ...olderPages],
      };
    },
  );

  const conversationList = queryClient.getQueryData<ConversationDto[]>(
    chatQueryKeys.conversationList,
  );
  const conversation = conversationList?.find(
    (listedConversation) => listedConversation.id === message.conversationId,
  );
  if (!conversationList || !conversation) {
    // A conversation we have not loaded yet (e.g. someone just started a DM with us).
    void queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversationList, exact: true });
    return;
  }
  if (conversation.lastMessage?.id === message.id) return;

  const isFromSomeoneElse = message.sender.id !== context.currentUserId;
  const isConversationOpen = message.conversationId === context.openConversationId;
  const updatedConversation: ConversationDto = {
    ...conversation,
    lastMessage: message,
    lastMessageAt: message.createdAt,
    unreadCount:
      isFromSomeoneElse && !isConversationOpen
        ? conversation.unreadCount + 1
        : conversation.unreadCount,
  };
  queryClient.setQueryData<ConversationDto[]>(chatQueryKeys.conversationList, [
    updatedConversation,
    ...conversationList.filter(
      (listedConversation) => listedConversation.id !== message.conversationId,
    ),
  ]);
}

/** Uploads one file; the returned attachment id is sent with the next message. */
export async function uploadAttachment(file: File): Promise<AttachmentDto> {
  const formData = new FormData();
  formData.append("files", file);
  const [attachment] = await apiRequest<AttachmentDto[]>("/attachments", {
    method: "POST",
    body: formData,
  });
  if (!attachment) throw new Error("Upload failed");
  return attachment;
}

/** Replaces one message's reactions in the cache (used for optimistic and server updates). */
export function setMessageReactions(
  queryClient: QueryClient,
  { conversationId, messageId, reactions }: ReactionUpdatePayload,
) {
  queryClient.setQueryData<MessagePages>(chatQueryKeys.messages(conversationId), (messagePages) =>
    messagePages
      ? {
          ...messagePages,
          pages: messagePages.pages.map((page) => ({
            ...page,
            items: page.items.map((message) =>
              message.id === messageId ? { ...message, reactions } : message,
            ),
          })),
        }
      : messagePages,
  );
}

/**
 * Toggles a reaction immediately in the UI, then confirms with the server. The server
 * broadcasts the authoritative result to everyone (including us) via `reaction:update`.
 */
export function useToggleReaction(conversationId: string) {
  const queryClient = useQueryClient();

  return async (message: MessageDto, emoji: string) => {
    const currentUserId = useAuthStore.getState().currentUser?.id;
    if (!currentUserId) return;

    setMessageReactions(queryClient, {
      conversationId,
      messageId: message.id,
      reactions: toggleReactionInSummaries(message.reactions, emoji, currentUserId),
    });

    try {
      const acknowledgement = await getSocket()
        .timeout(SOCKET_REQUEST_TIMEOUT_MS)
        .emitWithAck("reaction:toggle", { messageId: message.id, emoji });
      if (!acknowledgement.ok) throw new Error(acknowledgement.error);
      setMessageReactions(queryClient, acknowledgement.data);
    } catch (error) {
      // Undo the optimistic change.
      setMessageReactions(queryClient, {
        conversationId,
        messageId: message.id,
        reactions: message.reactions,
      });
      toast.error(error instanceof Error ? error.message : "Could not update reaction");
    }
  };
}

export function resetUnreadCount(queryClient: QueryClient, conversationId: string) {
  queryClient.setQueryData<ConversationDto[]>(chatQueryKeys.conversationList, (conversationList) =>
    conversationList?.map((conversation) =>
      conversation.id === conversationId ? { ...conversation, unreadCount: 0 } : conversation,
    ),
  );
}
