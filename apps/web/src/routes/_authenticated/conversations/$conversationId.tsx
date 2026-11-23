import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Users } from "lucide-react";
import { useEffect } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { conversationQuery, messagesQuery, resetUnreadCount } from "@/features/chat/chat-queries";
import { MessageComposer } from "@/features/chat/message-composer";
import { MessageList } from "@/features/chat/message-list";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";

/** URL: /conversations/:conversationId */
export const Route = createFileRoute("/_authenticated/conversations/$conversationId")({
  // Kick off both requests in parallel before rendering.
  loader: ({ context: { queryClient }, params: { conversationId } }) =>
    Promise.all([
      // Uses cached data if present; a failure here renders `errorComponent`.
      queryClient.query({ ...conversationQuery(conversationId), staleTime: "static" }),
      // Prefetch only: a failure surfaces later in <MessageList>, not as a route error.
      queryClient.infiniteQuery(messagesQuery(conversationId)).catch(() => undefined),
    ]),
  component: ConversationPage,
  errorComponent: ({ error }) => (
    <div className="flex flex-1 items-center justify-center text-sm text-destructive">
      {error instanceof Error ? error.message : "Could not open this conversation"}
    </div>
  ),
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: conversation } = useQuery(conversationQuery(conversationId));
  const currentUserId = useAuthStore((state) => state.currentUser?.id);
  const { data: newestMessageId } = useInfiniteQuery({
    ...messagesQuery(conversationId),
    select: (messagePages) => messagePages.pages[0]?.items[0]?.id,
  });

  const otherParticipant =
    conversation?.type === "DIRECT"
      ? conversation.members.find((member) => member.id !== currentUserId)
      : undefined;
  const isOtherParticipantOnline = useRealtimeStore((state) =>
    otherParticipant ? state.isOnlineByUserId[otherParticipant.id] : false,
  );

  // Mark as read on open and whenever a new message arrives while viewing.
  useEffect(() => {
    if (!newestMessageId) return;
    getSocket().emit("conversation:read", { conversationId });
    resetUnreadCount(queryClient, conversationId);
  }, [conversationId, newestMessageId, queryClient]);

  if (!conversation) return null;

  const subtitle =
    conversation.type === "GROUP"
      ? `${conversation.members.length} members`
      : isOtherParticipantOnline
        ? "Online"
        : `@${otherParticipant?.username ?? ""}`;

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-3">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          render={<Link to="/" aria-label="Back to conversations" />}
        >
          <ArrowLeft />
        </Button>
        {conversation.type === "GROUP" ? (
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Users className="size-4" />
          </div>
        ) : (
          <UserAvatar
            name={conversation.title}
            src={conversation.avatarUrl}
            isOnline={isOtherParticipantOnline}
          />
        )}
        <div className="min-w-0">
          <h1 className="truncate leading-tight font-semibold">{conversation.title}</h1>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </header>
      <MessageList conversation={conversation} />
      {/* `key` resets the draft and pending uploads when switching conversations. */}
      <MessageComposer key={conversationId} conversationId={conversationId} />
    </>
  );
}
