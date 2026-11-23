import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { isAuthenticated } from "@/stores/auth";

/**
 * Layout for pages only meant for signed-out visitors (login, register). The `_` prefix means
 * it adds no URL segment. Signed-in users are sent to the home page instead.
 */
export const Route = createFileRoute("/_unauthenticated")({
  beforeLoad: () => {
    if (isAuthenticated()) throw redirect({ to: "/" });
  },
  component: UnauthenticatedLayout,
});

function UnauthenticatedLayout() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <div className="flex items-center gap-2 text-lg font-semibold">
        <MessageCircle className="size-6 text-primary" /> Private Chat
      </div>
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </main>
  );
}
