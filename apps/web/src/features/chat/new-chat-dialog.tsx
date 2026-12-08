import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, SquarePen } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCreateConversation, userSearchQuery } from "./chat-queries";

export function NewChatDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  // Deferred so typing stays responsive while results load.
  const deferredSearchTerm = useDeferredValue(searchTerm.trim());
  const navigate = useNavigate();
  const { data: matchingUsers, isFetching } = useQuery(userSearchQuery(deferredSearchTerm));
  const createConversation = useCreateConversation();
  const pendingUserId =
    createConversation.isPending && createConversation.variables.type === "DIRECT"
      ? createConversation.variables.userId
      : undefined;

  const startDirectChat = (otherUserId: string) =>
    createConversation.mutate(
      { type: "DIRECT", userId: otherUserId },
      {
        onSuccess: (conversation) => {
          setIsOpen(false);
          setSearchTerm("");
          void navigate({
            to: "/conversations/$conversationId",
            params: { conversationId: conversation.id },
          });
        },
      },
    );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon" aria-label="New chat" />}>
        <SquarePen />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New chat</DialogTitle>
          <DialogDescription>Search people by name or username.</DialogDescription>
        </DialogHeader>
        <Input
          placeholder="Search…"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
        />
        <div className="-mx-2 flex max-h-80 min-h-24 flex-col overflow-y-auto">
          {isFetching && !matchingUsers && (
            <Loader2 className="mx-auto my-6 size-5 animate-spin text-muted-foreground" />
          )}
          {matchingUsers?.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No one found.</p>
          )}
          {matchingUsers?.map((user) => (
            <button
              key={user.id}
              type="button"
              disabled={createConversation.isPending}
              onClick={() => startDirectChat(user.id)}
              className="flex items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted disabled:opacity-50"
            >
              <UserAvatar name={user.displayName} src={user.avatarUrl} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{user.displayName}</div>
                <div className="truncate text-xs text-muted-foreground">@{user.username}</div>
              </div>
              {pendingUserId === user.id && (
                <Loader2
                  aria-label="Opening chat"
                  className="size-4 shrink-0 animate-spin text-muted-foreground"
                />
              )}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
