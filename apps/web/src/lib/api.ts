import type { AuthResponse } from "@chat/shared";
import { useAuthStore } from "@/stores/auth";
import { API_URL } from "./env";

export class ApiError extends Error {
  readonly status: number;
  readonly responseBody?: unknown;

  constructor(status: number, message: string, responseBody?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.responseBody = responseBody;
  }
}

type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** A plain object is sent as JSON; `FormData` is sent as multipart (file uploads). */
  body?: unknown;
  queryParams?: QueryParams;
  signal?: AbortSignal;
}

let inFlightRefresh: Promise<string | null> | null = null;

/**
 * Exchanges the httpOnly refresh cookie for a new access token.
 * Concurrent callers share one in-flight request (no refresh stampede).
 * Resolves to the new access token, or `null` if the session has ended.
 */
export function refreshAccessToken(): Promise<string | null> {
  inFlightRefresh ??= fetch(`${API_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
  })
    .then(async (response) => {
      if (!response.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }
      const authResponse = (await response.json()) as AuthResponse;
      useAuthStore.getState().setSession(authResponse);
      return authResponse.accessToken;
    })
    .catch(() => null)
    .finally(() => {
      inFlightRefresh = null;
    });
  return inFlightRefresh;
}

function buildUrl(path: string, queryParams?: QueryParams) {
  const url = new URL(`${API_URL}/api${path}`, window.location.origin);
  for (const [name, value] of Object.entries(queryParams ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
  }
  return url;
}

/** Nest errors look like `{ message: string | string[] }`; turn that into one readable string. */
async function toApiError(response: Response): Promise<ApiError> {
  const responseBody: unknown = await response.json().catch(() => undefined);
  const errorMessage = (responseBody as { message?: unknown } | undefined)?.message;
  const readableMessage = Array.isArray(errorMessage)
    ? errorMessage.join(", ")
    : typeof errorMessage === "string"
      ? errorMessage
      : response.statusText;
  return new ApiError(response.status, readableMessage, responseBody);
}

/**
 * Calls the API with the current access token. On a 401 it refreshes the token once
 * and retries the request.
 */
export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
  isRetryAfterRefresh = false,
): Promise<TResponse> {
  const { method = "GET", body, queryParams, signal } = options;
  const headers = new Headers({ Accept: "application/json" });
  const accessToken = useAuthStore.getState().accessToken;
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(buildUrl(path, queryParams), {
    method,
    headers,
    body: requestBody,
    credentials: "include",
    signal,
  });

  const isAuthEndpoint = path.startsWith("/auth/");
  if (response.status === 401 && !isRetryAfterRefresh && !isAuthEndpoint) {
    const newAccessToken = await refreshAccessToken();
    if (newAccessToken) return apiRequest<TResponse>(path, options, true);
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as TResponse;
  return (await response.json()) as TResponse;
}
