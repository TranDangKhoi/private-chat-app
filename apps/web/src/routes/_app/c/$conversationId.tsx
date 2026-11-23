import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, Users } from 'lucide-react';
import { useEffect } from 'react';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { clearUnread, conversationQuery, messagesQuery } from '@/features/chat/api';
import { MessageComposer } from '@/features/chat/message-composer';
import { MessageList } from '@/features/chat/message-list';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';

export const Route = createFileRoute('/_app/c/$conversationId')({
  // Kick off both requests in parallel before rendering.
  loader: ({ context: { queryClient }, params: { conversationId } }) =>
    Promise.all([
      queryClient.ensureQueryData(conversationQuery(conversationId)),
      queryClient.prefetchInfiniteQuery(messagesQuery(conversationId)),
    ]),
  component: ConversationPage,
  errorComponent: ({ error }) => (
    <div className="flex flex-1 items-center justify-center text-sm text-destructive">
      {error instanceof Error ? error.message : 'Could not open this conversation'}
    </div>
  ),
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  const qc = useQueryClient();
  const { data: conversation } = useQuery(conversationQuery(conversationId));
  const meId = useAuth((s) => s.user?.id);
  const { data: newestId } = useInfiniteQuery({
    ...messagesQuery(conversationId),
    select: (data) => data.pages[0]?.items[0]?.id,
  });

  const other =
    conversation?.type === 'DIRECT' ? conversation.members.find((m) => m.id !== meId) : undefined;
  const online = useRealtime((s) => (other ? s.online[other.id] : false));

  // Mark as read on open and whenever a new message arrives while viewing.
  useEffect(() => {
    if (!newestId) return;
    getSocket().emit('conversation:read', { conversationId });
    clearUnread(qc, conversationId);
  }, [conversationId, newestId, qc]);

  if (!conversation) return null;

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-3">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          render={<Link to="/" aria-label="Back" />}
        >
          <ArrowLeft />
        </Button>
        {conversation.type === 'GROUP' ? (
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Users className="size-4" />
          </div>
        ) : (
          <UserAvatar name={conversation.title} src={conversation.avatarUrl} online={online} />
        )}
        <div className="min-w-0">
          <h1 className="truncate leading-tight font-semibold">{conversation.title}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {conversation.type === 'GROUP'
              ? `${conversation.members.length} members`
              : online
                ? 'Online'
                : `@${other?.username ?? ''}`}
          </p>
        </div>
      </header>
      <MessageList conversation={conversation} />
      <MessageComposer conversationId={conversationId} />
    </>
  );
}
