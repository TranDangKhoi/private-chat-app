import type { ConversationDto } from '@chat/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Users } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatListTime } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';
import { conversationsQuery } from './api';

export function ConversationList() {
  const { data, isPending, isError } = useQuery(conversationsQuery());

  if (isPending) {
    return (
      <div className="flex flex-col gap-3 p-3">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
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
  if (data.length === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        No conversations yet. Start one with the + button.
      </p>
    );
  }

  return (
    <nav className="flex flex-col p-2">
      {data.map((c) => (
        <ConversationItem key={c.id} conversation={c} />
      ))}
    </nav>
  );
}

function ConversationItem({ conversation: c }: { conversation: ConversationDto }) {
  const meId = useAuth((s) => s.user?.id);
  const other = c.type === 'DIRECT' ? c.members.find((m) => m.id !== meId) : undefined;
  const online = useRealtime((s) => (other ? s.online[other.id] : false));
  const someoneTyping = useRealtime((s) => (s.typing[c.id]?.length ?? 0) > 0);

  const preview = someoneTyping
    ? 'typing…'
    : c.lastMessage
      ? `${c.lastMessage.sender.id === meId ? 'You: ' : ''}${c.lastMessage.content}`
      : 'No messages yet';

  return (
    <Link
      to="/c/$conversationId"
      params={{ conversationId: c.id }}
      className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted data-[status=active]:bg-muted"
    >
      {c.type === 'GROUP' ? (
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Users className="size-5" />
        </div>
      ) : (
        <UserAvatar name={c.title} src={c.avatarUrl} online={online} size="lg" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{c.title}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatListTime(c.lastMessageAt)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={
              someoneTyping
                ? 'truncate text-sm text-primary italic'
                : 'truncate text-sm text-muted-foreground'
            }
          >
            {preview}
          </span>
          {c.unreadCount > 0 && (
            <Badge className="h-5 min-w-5 shrink-0 justify-center px-1.5 tabular-nums">
              {c.unreadCount > 99 ? '99+' : c.unreadCount}
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}
