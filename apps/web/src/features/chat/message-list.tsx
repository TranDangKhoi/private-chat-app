import type { ConversationDto, MessageDto } from "@chat/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { formatMessageTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";
import { messagesQuery, useToggleReaction } from "./chat-queries";
import { MessageAttachments } from "./message-attachments";
import { MessageReactions, ReactionPicker } from "./message-reactions";

/** Consecutive messages from the same sender within this window are visually grouped. */
const MESSAGE_GROUPING_WINDOW_MS = 5 * 60_000;
/** Start loading older messages a bit before the user actually reaches the top. */
const LOAD_OLDER_MESSAGES_MARGIN = "200px";

/**
 * Uses `flex-col-reverse` so the scroll position naturally sticks to the newest message
 * without any manual scroll management. Older pages load when the top marker scrolls into view.
 */
export function MessageList({ conversation }: { conversation: ConversationDto }) {
  const currentUserId = useAuthStore((state) => state.currentUser?.id);
  const {
    data: messagePages,
    isPending,
    hasNextPage: hasOlderMessages,
    fetchNextPage: fetchOlderMessages,
    isFetchingNextPage: isFetchingOlderMessages,
  } = useInfiniteQuery(messagesQuery(conversation.id));
  const loadOlderMarkerRef = useRef<HTMLDivElement>(null);
  const toggleReaction = useToggleReaction(conversation.id);

  useEffect(() => {
    const loadOlderMarker = loadOlderMarkerRef.current;
    if (!loadOlderMarker || !hasOlderMessages) return;
    const observer = new IntersectionObserver(
      ([markerEntry]) => {
        if (markerEntry?.isIntersecting && !isFetchingOlderMessages) void fetchOlderMessages();
      },
      { rootMargin: LOAD_OLDER_MESSAGES_MARGIN },
    );
    observer.observe(loadOlderMarker);
    return () => observer.disconnect();
  }, [hasOlderMessages, isFetchingOlderMessages, fetchOlderMessages]);

  const typingUserIds = useRealtimeStore(
    (state) => state.typingUserIdsByConversationId[conversation.id],
  );
  const typingUserNames = (typingUserIds ?? [])
    .map((userId) => conversation.members.find((member) => member.id === userId)?.displayName)
    .filter(Boolean);

  if (isPending) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Newest first (matches API order + flex-col-reverse).
  const messagesNewestFirst = messagePages?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-1 flex-col-reverse overflow-y-auto px-4 py-3">
      <div className="h-5 text-xs text-muted-foreground italic">
        {typingUserNames.length > 0 &&
          `${typingUserNames.join(", ")} ${typingUserNames.length > 1 ? "are" : "is"} typing…`}
      </div>
      {messagesNewestFirst.map((message, index) => (
        <MessageBubble
          key={message.id}
          message={message}
          members={conversation.members}
          isSentByCurrentUser={message.sender.id === currentUserId}
          showSenderName={conversation.type === "GROUP"}
          // The list is reversed, so the message shown above this one is the next array item.
          isContinuationOfPrevious={isSameSenderShortlyAfter(
            messagesNewestFirst[index + 1],
            message,
          )}
          onToggleReaction={(emoji) => void toggleReaction(message, emoji)}
        />
      ))}
      <div ref={loadOlderMarkerRef} className="flex justify-center py-2">
        {isFetchingOlderMessages && (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        )}
        {!hasOlderMessages && messagesNewestFirst.length > 0 && (
          <span className="text-xs text-muted-foreground">Beginning of the conversation</span>
        )}
      </div>
    </div>
  );
}

const isSameSenderShortlyAfter = (previousMessage: MessageDto | undefined, message: MessageDto) =>
  !!previousMessage &&
  previousMessage.sender.id === message.sender.id &&
  new Date(message.createdAt).getTime() - new Date(previousMessage.createdAt).getTime() <
    MESSAGE_GROUPING_WINDOW_MS;

interface MessageBubbleProps {
  message: MessageDto;
  members: ConversationDto["members"];
  isSentByCurrentUser: boolean;
  showSenderName: boolean;
  isContinuationOfPrevious: boolean;
  onToggleReaction: (emoji: string) => void;
}

function MessageBubble({
  message,
  members,
  isSentByCurrentUser,
  showSenderName,
  isContinuationOfPrevious,
  onToggleReaction,
}: MessageBubbleProps) {
  const hasText = message.content.length > 0;
  const sentAt = (
    <time
      dateTime={message.createdAt}
      className={cn(
        "text-[0.65rem]",
        hasText ? "ml-2 inline-block translate-y-0.5" : "px-1 text-muted-foreground",
        hasText && (isSentByCurrentUser ? "text-primary-foreground/70" : "text-muted-foreground"),
      )}
    >
      {formatMessageTime(message.createdAt)}
    </time>
  );

  return (
    <div
      className={cn(
        "group/message flex items-end gap-2",
        isSentByCurrentUser && "flex-row-reverse",
        isContinuationOfPrevious ? "mt-0.5" : "mt-3",
      )}
    >
      {!isSentByCurrentUser && (
        <div className="w-8 shrink-0 self-start pt-5">
          {!isContinuationOfPrevious && (
            <UserAvatar
              name={message.sender.displayName}
              src={message.sender.avatarUrl}
              size="sm"
            />
          )}
        </div>
      )}
      <div
        className={cn(
          "flex max-w-[75%] flex-col gap-1",
          isSentByCurrentUser ? "items-end" : "items-start",
        )}
      >
        {showSenderName && !isSentByCurrentUser && !isContinuationOfPrevious && (
          <span className="px-1 text-xs text-muted-foreground">{message.sender.displayName}</span>
        )}
        <div className={cn("flex items-center gap-1", isSentByCurrentUser && "flex-row-reverse")}>
          <div
            className={cn("flex flex-col gap-1", isSentByCurrentUser ? "items-end" : "items-start")}
          >
            {message.attachments.length > 0 && (
              <MessageAttachments
                attachments={message.attachments}
                isSentByCurrentUser={isSentByCurrentUser}
              />
            )}
            {hasText ? (
              <div
                className={cn(
                  "rounded-2xl px-3 py-1.5 text-sm break-words whitespace-pre-wrap",
                  isSentByCurrentUser ? "bg-primary text-primary-foreground" : "bg-muted",
                )}
              >
                {message.content}
                {sentAt}
              </div>
            ) : (
              sentAt
            )}
          </div>
          <ReactionPicker onPick={onToggleReaction} />
        </div>
        <MessageReactions message={message} members={members} onToggleReaction={onToggleReaction} />
      </div>
    </div>
  );
}
