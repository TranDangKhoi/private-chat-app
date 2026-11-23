import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Loader2, SquarePen } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCreateConversation, userSearchQuery } from './api';

export function NewChatDialog() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const deferredQ = useDeferredValue(q.trim());
  const navigate = useNavigate();
  const { data: users, isFetching } = useQuery(userSearchQuery(deferredQ));
  const create = useCreateConversation();

  const startChat = (userId: string) =>
    create.mutate(
      { type: 'DIRECT', userId },
      {
        onSuccess: (c) => {
          setOpen(false);
          setQ('');
          void navigate({ to: '/c/$conversationId', params: { conversationId: c.id } });
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon" aria-label="New chat" />}>
        <SquarePen />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New chat</DialogTitle>
          <DialogDescription>Search people by name or username.</DialogDescription>
        </DialogHeader>
        <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="-mx-2 flex max-h-80 min-h-24 flex-col overflow-y-auto">
          {isFetching && !users && (
            <Loader2 className="mx-auto my-6 size-5 animate-spin text-muted-foreground" />
          )}
          {users?.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No one found.</p>
          )}
          {users?.map((u) => (
            <button
              key={u.id}
              type="button"
              disabled={create.isPending}
              onClick={() => startChat(u.id)}
              className="flex items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted disabled:opacity-50"
            >
              <UserAvatar name={u.displayName} src={u.avatarUrl} />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{u.displayName}</div>
                <div className="truncate text-xs text-muted-foreground">@{u.username}</div>
              </div>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
