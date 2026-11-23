import { type ConversationDto, type MessageDto, QUICK_REACTION_EMOJIS } from "@chat/shared";
import { SmilePlus } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth";

interface MessageReactionsProps {
  message: MessageDto;
  members: ConversationDto["members"];
  onToggleReaction: (emoji: string) => void;
}

/** The reaction pills under a message. Clicking a pill adds/removes your reaction. */
export function MessageReactions({ message, members, onToggleReaction }: MessageReactionsProps) {
  const currentUserId = useAuthStore((state) => state.currentUser?.id);
  if (message.reactions.length === 0) return null;

  const getDisplayName = (userId: string) =>
    userId === currentUserId
      ? "You"
      : (members.find((member) => member.id === userId)?.displayName ?? "Someone");

  return (
    <div className="flex flex-wrap gap-1">
      {message.reactions.map((reaction) => {
        const hasCurrentUserReacted = !!currentUserId && reaction.userIds.includes(currentUserId);
        return (
          <button
            key={reaction.emoji}
            type="button"
            onClick={() => onToggleReaction(reaction.emoji)}
            title={reaction.userIds.map(getDisplayName).join(", ")}
            aria-pressed={hasCurrentUserReacted}
            aria-label={`${reaction.emoji} ${reaction.count}`}
            className={cn(
              "flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums transition-colors",
              hasCurrentUserReacted
                ? "border-primary/40 bg-primary/10 text-primary"
                : "bg-background hover:bg-muted",
            )}
          >
            <span className="text-sm leading-none">{reaction.emoji}</span>
            {reaction.count}
          </button>
        );
      })}
    </div>
  );
}

/** The small smiley button that opens the quick-reaction palette. */
export function ReactionPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        aria-label="Add reaction"
        className="flex size-7 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity group-hover/message:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 data-[popup-open]:opacity-100"
      >
        <SmilePlus className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto flex-row gap-0.5 rounded-full p-1">
        {QUICK_REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`React with ${emoji}`}
            onClick={() => {
              onPick(emoji);
              setIsOpen(false);
            }}
            className="flex size-9 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 hover:bg-muted"
          >
            {emoji}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
