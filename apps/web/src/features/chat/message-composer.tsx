import { sendMessageSchema } from '@chat/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { type FormEvent, useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';
import { applyIncomingMessage } from './api';

const composerSchema = sendMessageSchema.pick({ content: true });
const TYPING_IDLE_MS = 2_500;

/** Emits `typing:set` on change and auto-clears after a short idle period. */
function useTypingIndicator(conversationId: string) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = useRef(false);

  const set = (value: boolean) => {
    clearTimeout(timer.current);
    if (value) timer.current = setTimeout(() => set(false), TYPING_IDLE_MS);
    if (active.current === value) return;
    active.current = value;
    getSocket().emit('typing:set', { conversationId, isTyping: value });
  };

  // Stop "typing" when switching conversations or unmounting.
  useEffect(() => {
    const t = timer;
    const a = active;
    return () => {
      clearTimeout(t.current);
      if (a.current) {
        a.current = false;
        getSocket().emit('typing:set', { conversationId, isTyping: false });
      }
    };
  }, [conversationId]);

  return set;
}

export function MessageComposer({ conversationId }: { conversationId: string }) {
  const qc = useQueryClient();
  const connected = useRealtime((s) => s.connected);
  const setTyping = useTypingIndicator(conversationId);

  const form = useForm({
    resolver: zodResolver(composerSchema),
    defaultValues: { content: '' },
  });

  const send = async ({ content }: { content: string }) => {
    setTyping(false);
    form.reset();
    try {
      const res = await getSocket()
        .timeout(10_000)
        .emitWithAck('message:send', { conversationId, content, clientId: crypto.randomUUID() });
      if (!res.ok) throw new Error(res.error);
      applyIncomingMessage(qc, res.data, {
        meId: useAuth.getState().user?.id,
        activeConversationId: conversationId,
      });
    } catch (err) {
      form.setValue('content', content);
      toast.error(err instanceof Error ? err.message : 'Message not sent');
    }
  };

  const onSubmit = (e?: FormEvent) => form.handleSubmit(send)(e);

  return (
    <form onSubmit={onSubmit} className="flex items-end gap-2 border-t bg-background p-3">
      <Controller
        name="content"
        control={form.control}
        render={({ field }) => (
          <Textarea
            {...field}
            onChange={(e) => {
              field.onChange(e);
              setTyping(true);
            }}
            rows={1}
            placeholder={connected ? 'Write a message…' : 'Connecting…'}
            className="max-h-40 min-h-10 resize-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void onSubmit();
              }
            }}
          />
        )}
      />
      <Button
        type="submit"
        size="icon-lg"
        disabled={!connected || form.formState.isSubmitting}
        aria-label="Send"
      >
        <SendHorizontal />
      </Button>
    </form>
  );
}
