import type { ConversationDto, MessageDto } from "@chat/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatConversationListTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";
import { conversationListQuery } from "./chat-queries";

const SKELETON_ROW_COUNT = 8;
const MAX_DISPLAYED_UNREAD_COUNT = 99;

export function ConversationList() {
  const { data: conversations, isPending, isError } = useQuery(conversationListQuery());

  if (isPending) {
    return (
      <div className="flex flex-col gap-3 p-3">
        {Array.from({ length: SKELETON_ROW_COUNT }, (_, rowIndex) => (
          <div key={rowIndex} className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (isError) {
    return <p className="p-4 text-sm text-destructive">Could not load conversations.</p>;
  }
  if (conversations.length === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        No conversations yet. Start one with the + button.
      </p>
    );
  }

  return (
    <nav className="flex flex-col p-2">
      {conversations.map((conversation) => (
        <ConversationListItem key={conversation.id} conversation={conversation} />
      ))}
    </nav>
  );
}

function ConversationListItem({ conversation }: { conversation: ConversationDto }) {
  const currentUserId = useAuthStore((state) => state.currentUser?.id);
  const otherParticipant =
    conversation.type === "DIRECT"
      ? conversation.members.find((member) => member.id !== currentUserId)
      : undefined;
  const isOtherParticipantOnline = useRealtimeStore((state) =>
    otherParticipant ? state.isOnlineByUserId[otherParticipant.id] : false,
  );
  const isSomeoneTyping = useRealtimeStore(
    (state) => (state.typingUserIdsByConversationId[conversation.id]?.length ?? 0) > 0,
  );

  const { lastMessage } = conversation;
  const previewText = isSomeoneTyping
    ? "typing…"
    : lastMessage
      ? `${lastMessage.sender.id === currentUserId ? "You: " : ""}${describeMessageForPreview(lastMessage)}`
      : "No messages yet";

  return (
    <Link
      to="/conversations/$conversationId"
      params={{ conversationId: conversation.id }}
      className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted data-[status=active]:bg-muted"
    >
      {conversation.type === "GROUP" ? (
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Users className="size-5" />
        </div>
      ) : (
        <UserAvatar
          name={conversation.title}
          src={conversation.avatarUrl}
          isOnline={isOtherParticipantOnline}
          size="lg"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{conversation.title}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatConversationListTime(conversation.lastMessageAt)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={
              isSomeoneTyping
                ? "truncate text-sm text-primary italic"
                : "truncate text-sm text-muted-foreground"
            }
          >
            {previewText}
          </span>
          {conversation.unreadCount > 0 && (
            <Badge className="h-5 min-w-5 shrink-0 justify-center px-1.5 tabular-nums">
              {conversation.unreadCount > MAX_DISPLAYED_UNREAD_COUNT
                ? `${MAX_DISPLAYED_UNREAD_COUNT}+`
                : conversation.unreadCount}
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}

/** One-line summary of a message for the conversation list, e.g. "📷 2 photos". */
function describeMessageForPreview(message: MessageDto) {
  if (message.content) return message.content;
  const imageCount = message.attachments.filter((attachment) => attachment.kind === "IMAGE").length;
  const fileCount = message.attachments.length - imageCount;
  if (imageCount > 0 && fileCount === 0) {
    return imageCount === 1 ? "📷 Photo" : `📷 ${imageCount} photos`;
  }
  if (fileCount === 1 && imageCount === 0) {
    return `📎 ${message.attachments[0]?.originalFileName ?? "File"}`;
  }
  return `📎 ${message.attachments.length} attachments`;
}
