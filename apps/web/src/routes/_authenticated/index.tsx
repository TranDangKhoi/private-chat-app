import { createFileRoute } from "@tanstack/react-router";
import { MessagesSquare } from "lucide-react";

export const Route = createFileRoute("/_authenticated/")({
  component: NoConversationSelected,
});

/** Shown in the main panel until the user picks a conversation. */
function NoConversationSelected() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
      <MessagesSquare className="size-12 opacity-40" />
      <p>Select a conversation or start a new one.</p>
    </div>
  );
}
