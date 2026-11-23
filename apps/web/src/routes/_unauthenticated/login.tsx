import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/features/auth/login-form";

export const Route = createFileRoute("/_unauthenticated/login")({
  /** `?redirect=/conversations/123` brings the user back to where they were. */
  validateSearch: z.object({ redirect: z.string().optional() }),
  component: LoginPage,
});

/** Only follow same-app paths, so the redirect can't send users to another website. */
const isSafeRedirectPath = (path: string | undefined): path is string =>
  !!path && path.startsWith("/") && !path.startsWith("//");

function LoginPage() {
  const { redirect: redirectPath } = Route.useSearch();
  const router = useRouter();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome back</CardTitle>
        <CardDescription>Sign in to continue chatting.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <LoginForm
          onLoggedIn={() =>
            router.history.push(isSafeRedirectPath(redirectPath) ? redirectPath : "/")
          }
        />
        <p className="text-center text-sm text-muted-foreground">
          No account?{" "}
          <Link to="/register" className="font-medium text-primary hover:underline">
            Create one
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
