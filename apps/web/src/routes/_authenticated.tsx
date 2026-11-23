import { createFileRoute, Outlet, redirect, useParams } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { UserMenu } from "@/features/auth/user-menu";
import { ConversationList } from "@/features/chat/conversation-list";
import { NewChatDialog } from "@/features/chat/new-chat-dialog";
import { useChatSocketEvents } from "@/features/chat/use-chat-socket-events";
import { cn } from "@/lib/utils";
import { isAuthenticated } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";

/**
 * Layout for every page that requires a signed-in user (the `_` prefix means it adds no URL
 * segment). Signed-out visitors are sent to /login and brought back afterwards.
 */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ location }) => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  useChatSocketEvents();
  const isSocketConnected = useRealtimeStore((state) => state.isSocketConnected);
  const { conversationId: openConversationId } = useParams({ strict: false });
  const isConversationOpen = Boolean(openConversationId);

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* On mobile the sidebar and the open conversation are separate screens. */}
      <aside
        className={cn(
          "flex w-full flex-col border-r md:w-80 md:shrink-0",
          isConversationOpen && "hidden md:flex",
        )}
      >
        <header className="flex h-14 items-center justify-between border-b px-3">
          <div className="flex items-center gap-2 font-semibold">
            <MessageCircle className="size-5 text-primary" />
            Chats
            <span
              title={isSocketConnected ? "Connected" : "Reconnecting…"}
              className={cn(
                "size-2 rounded-full",
                isSocketConnected ? "bg-emerald-500" : "bg-amber-500",
              )}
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
      <main
        className={cn("min-w-0 flex-1 flex-col", isConversationOpen ? "flex" : "hidden md:flex")}
      >
        <Outlet />
      </main>
    </div>
  );
}
