import { MAX_MESSAGE_LENGTH, sendMessageFieldsSchema } from "@chat/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, FileText, Loader2, Paperclip, SendHorizontal, X } from "lucide-react";
import {
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";
import { applyIncomingMessage, SOCKET_REQUEST_TIMEOUT_MS } from "./chat-queries";
import { type PendingAttachment, useAttachmentUploads } from "./use-attachment-uploads";

const messageFormSchema = sendMessageFieldsSchema.pick({ content: true });
/** Tell others we stopped typing after this long without a keystroke. */
const STOP_TYPING_AFTER_IDLE_MS = 2_500;

/** True when the user is dragging files (not, say, selected text) over the composer. */
const isDraggingFilesEvent = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** Emits `typing:set` while the user types and automatically stops after a short idle period. */
function useTypingIndicator(conversationId: string) {
  const stopTypingTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isTypingRef = useRef(false);

  const setIsTyping = (isTyping: boolean) => {
    clearTimeout(stopTypingTimeoutRef.current);
    if (isTyping) {
      stopTypingTimeoutRef.current = setTimeout(
        () => setIsTyping(false),
        STOP_TYPING_AFTER_IDLE_MS,
      );
    }
    if (isTypingRef.current === isTyping) return; // only emit when the state changes
    isTypingRef.current = isTyping;
    getSocket().emit("typing:set", { conversationId, isTyping });
  };

  // Stop "typing" when switching conversations or unmounting.
  useEffect(() => {
    const stopTypingTimeout = stopTypingTimeoutRef;
    const isTypingState = isTypingRef;
    return () => {
      clearTimeout(stopTypingTimeout.current);
      if (isTypingState.current) {
        isTypingState.current = false;
        getSocket().emit("typing:set", { conversationId, isTyping: false });
      }
    };
  }, [conversationId]);

  return setIsTyping;
}

/**
 * Text input with attachments. Files can be added with the paperclip button, by pasting
 * (e.g. a screenshot) or by dragging them onto the composer.
 * Render it with `key={conversationId}` so drafts don't leak between conversations.
 */
export function MessageComposer({ conversationId }: { conversationId: string }) {
  const queryClient = useQueryClient();
  const isSocketConnected = useRealtimeStore((state) => state.isSocketConnected);
  const setIsTyping = useTypingIndicator(conversationId);
  const attachments = useAttachmentUploads();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const form = useForm({
    resolver: zodResolver(messageFormSchema),
    defaultValues: { content: "" },
  });

  const sendMessage = async ({ content }: { content: string }) => {
    const text = content.trim();
    const { uploadedAttachmentIds } = attachments;
    if (!text && uploadedAttachmentIds.length === 0) return;
    if (attachments.isUploading) {
      toast.info("Wait for the uploads to finish");
      return;
    }

    setIsTyping(false);
    form.reset();
    try {
      const acknowledgement = await getSocket()
        .timeout(SOCKET_REQUEST_TIMEOUT_MS)
        .emitWithAck("message:send", {
          conversationId,
          content: text,
          attachmentIds: uploadedAttachmentIds,
          clientMessageId: crypto.randomUUID(),
        });
      if (!acknowledgement.ok) throw new Error(acknowledgement.error);
      attachments.clearAttachments();
      applyIncomingMessage(queryClient, acknowledgement.data, {
        currentUserId: useAuthStore.getState().currentUser?.id,
        openConversationId: conversationId,
      });
    } catch (error) {
      form.setValue("content", content); // give the text back so nothing is lost
      toast.error(error instanceof Error ? error.message : "Message not sent");
    }
  };

  const submitForm = (event?: FormEvent) => form.handleSubmit(sendMessage)(event);

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = [...event.clipboardData.files];
    if (pastedFiles.length === 0) return; // normal text paste
    event.preventDefault();
    attachments.addFiles(pastedFiles);
  };

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsDraggingFiles(false);
    attachments.addFiles([...event.dataTransfer.files]);
  };

  return (
    // The drop handlers make the whole composer a drop zone. That's a mouse convenience only;
    // the "Attach files" button is the accessible way to add files.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      onSubmit={submitForm}
      onDragOver={(event) => {
        if (!isDraggingFilesEvent(event)) return;
        event.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={(event) => {
        // Ignore leaving into a child element of the form.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsDraggingFiles(false);
        }
      }}
      onDrop={handleDrop}
      className={cn(
        "flex flex-col gap-2 border-t bg-background p-3 transition-colors",
        isDraggingFiles && "bg-primary/5 ring-2 ring-primary/40 ring-inset",
      )}
    >
      {attachments.pendingAttachments.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {attachments.pendingAttachments.map((pending) => (
            <PendingAttachmentPreview
              key={pending.localId}
              pending={pending}
              onRemove={() => attachments.removeAttachment(pending.localId)}
            />
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            attachments.addFiles([...(event.target.files ?? [])]);
            event.target.value = ""; // allow picking the same file again
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Attach files"
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip />
        </Button>
        <Controller
          name="content"
          control={form.control}
          render={({ field }) => (
            <Textarea
              {...field}
              onChange={(event) => {
                field.onChange(event);
                setIsTyping(true);
              }}
              onPaste={handlePaste}
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={
                isDraggingFiles
                  ? "Drop files to attach"
                  : isSocketConnected
                    ? "Write a message…"
                    : "Connecting…"
              }
              className="max-h-40 min-h-10 resize-none"
              onKeyDown={(event) => {
                // Enter sends, Shift+Enter adds a new line; ignore Enter while an IME is composing.
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submitForm();
                }
              }}
            />
          )}
        />
        <Button
          type="submit"
          size="icon-lg"
          disabled={!isSocketConnected || form.formState.isSubmitting || attachments.isUploading}
          aria-label={attachments.isUploading ? "Uploading…" : "Send"}
        >
          {attachments.isUploading ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </div>
    </form>
  );
}

function PendingAttachmentPreview({
  pending,
  onRemove,
}: {
  pending: PendingAttachment;
  onRemove: () => void;
}) {
  return (
    <div
      className={cn(
        "relative flex h-16 shrink-0 items-center overflow-hidden rounded-lg border bg-muted",
        pending.previewUrl ? "w-16" : "max-w-48 gap-2 px-2",
        pending.status === "failed" && "border-destructive",
      )}
      title={pending.file.name}
    >
      {pending.previewUrl ? (
        <img src={pending.previewUrl} alt={pending.file.name} className="size-full object-cover" />
      ) : (
        <>
          <FileText className="size-6 shrink-0 text-muted-foreground" />
          <span className="truncate pr-4 text-xs">{pending.file.name}</span>
        </>
      )}

      {pending.status === "uploading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/60">
          <Loader2 className="size-5 animate-spin" />
        </div>
      )}
      {pending.status === "failed" && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/70">
          <AlertCircle className="size-5 text-destructive" />
        </div>
      )}

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${pending.file.name}`}
        className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-background/90 text-foreground shadow hover:bg-background"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}
