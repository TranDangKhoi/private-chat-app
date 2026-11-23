import { createFileRoute, Outlet, redirect, useParams } from '@tanstack/react-router';
import { MessageCircle } from 'lucide-react';
import { UserMenu } from '@/features/auth/user-menu';
import { ConversationList } from '@/features/chat/conversation-list';
import { NewChatDialog } from '@/features/chat/new-chat-dialog';
import { useChatSocket } from '@/features/chat/use-chat-socket';
import { cn } from '@/lib/utils';
import { isAuthenticated } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';

export const Route = createFileRoute('/_app')({
  beforeLoad: ({ location }) => {
    if (!isAuthenticated()) {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
  },
  component: AppLayout,
});

function AppLayout() {
  useChatSocket();
  const connected = useRealtime((s) => s.connected);
  const { conversationId } = useParams({ strict: false });

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* On mobile the sidebar and the chat are separate screens. */}
      <aside
        className={cn(
          'flex w-full flex-col border-r md:w-80 md:shrink-0',
          conversationId && 'hidden md:flex',
        )}
      >
        <header className="flex h-14 items-center justify-between border-b px-3">
          <div className="flex items-center gap-2 font-semibold">
            <MessageCircle className="size-5 text-primary" />
            Chats
            <span
              title={connected ? 'Connected' : 'Reconnecting…'}
              className={cn('size-2 rounded-full', connected ? 'bg-emerald-500' : 'bg-amber-500')}
            />
          </div>
          <NewChatDialog />
        </header>
        <div className="flex-1 overflow-y-auto">
          <ConversationList />
        </div>
        <footer className="border-t p-2">
          <UserMenu />
        </footer>
      </aside>
      <main className={cn('min-w-0 flex-1 flex-col', conversationId ? 'flex' : 'hidden md:flex')}>
        <Outlet />
      </main>
    </div>
  );
}
