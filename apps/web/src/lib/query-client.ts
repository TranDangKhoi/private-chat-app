import { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "./api";

const MAX_RETRIES = 2;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry network/server errors, but not 4xx errors (retrying would fail the same way).
      retry: (failureCount, error) => {
        const isClientError = error instanceof ApiError && error.status < 500;
        return !isClientError && failureCount < MAX_RETRIES;
      },
    },
    mutations: {
      onError: (error) => toast.error(error.message || "Something went wrong"),
    },
  },
});
