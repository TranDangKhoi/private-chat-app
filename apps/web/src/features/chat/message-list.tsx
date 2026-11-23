import type { ConversationDto, MessageDto } from '@chat/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';
import { formatMessageTime } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';
import { messagesQuery } from './api';

const GROUP_WINDOW_MS = 5 * 60_000;

/**
 * Uses `flex-col-reverse` so the scroll position naturally sticks to the newest message
 * without any manual scroll management. Older pages load when the top sentinel is visible.
 */
export function MessageList({ conversation }: { conversation: ConversationDto }) {
  const meId = useAuth((s) => s.user?.id);
  const { data, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery(
    messagesQuery(conversation.id),
  );
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const typingIds = useRealtime((s) => s.typing[conversation.id]);
  const typingNames = (typingIds ?? [])
    .map((id) => conversation.members.find((m) => m.id === id)?.displayName)
    .filter(Boolean);

  if (isPending) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Newest first (matches API order + flex-col-reverse).
  const messages = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-1 flex-col-reverse overflow-y-auto px-4 py-3">
      <div className="h-5 text-xs text-muted-foreground italic">
        {typingNames.length > 0 &&
          `${typingNames.join(', ')} ${typingNames.length > 1 ? 'are' : 'is'} typing…`}
      </div>
      {messages.map((m, i) => (
        <MessageBubble
          key={m.id}
          message={m}
          mine={m.sender.id === meId}
          showGroup={conversation.type === 'GROUP'}
          // In reversed order, the "previous" message visually is the next item in the array.
          continued={isContinuation(messages[i + 1], m)}
        />
      ))}
      <div ref={sentinelRef} className="flex justify-center py-2">
        {isFetchingNextPage && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        {!hasNextPage && messages.length > 0 && (
          <span className="text-xs text-muted-foreground">Beginning of the conversation</span>
        )}
      </div>
    </div>
  );
}

const isContinuation = (prev: MessageDto | undefined, cur: MessageDto) =>
  !!prev &&
  prev.sender.id === cur.sender.id &&
  new Date(cur.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_WINDOW_MS;

function MessageBubble({
  message,
  mine,
  showGroup,
  continued,
}: {
  message: MessageDto;
  mine: boolean;
  showGroup: boolean;
  continued: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-end gap-2',
        mine && 'flex-row-reverse',
        continued ? 'mt-0.5' : 'mt-3',
      )}
    >
      {!mine && (
        <div className="w-8 shrink-0">
          {!continued && (
            <UserAvatar
              name={message.sender.displayName}
              src={message.sender.avatarUrl}
              size="sm"
            />
          )}
        </div>
      )}
      <div className={cn('flex max-w-[75%] flex-col', mine ? 'items-end' : 'items-start')}>
        {showGroup && !mine && !continued && (
          <span className="mb-0.5 px-1 text-xs text-muted-foreground">
            {message.sender.displayName}
          </span>
        )}
        <div
          className={cn(
            'rounded-2xl px-3 py-1.5 text-sm break-words whitespace-pre-wrap',
            mine ? 'bg-primary text-primary-foreground' : 'bg-muted',
          )}
        >
          {message.content}
          <time
            dateTime={message.createdAt}
            className={cn(
              'ml-2 inline-block translate-y-0.5 text-[0.65rem]',
              mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
            )}
          >
            {formatMessageTime(message.createdAt)}
          </time>
        </div>
      </div>
    </div>
  );
}
