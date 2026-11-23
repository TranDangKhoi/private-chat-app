import type { AuthResponse, CurrentUserDto, LoginInput, RegisterInput } from "@chat/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { apiRequest } from "@/lib/api";
import { destroySocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/auth";

export function useLogin() {
  return useMutation({
    mutationFn: (input: LoginInput) =>
      apiRequest<AuthResponse>("/auth/login", { method: "POST", body: input }),
    onSuccess: (authResponse) => useAuthStore.getState().setSession(authResponse),
    onError: () => undefined, // shown inline in the form instead of as a toast
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiRequest<AuthResponse>("/auth/register", { method: "POST", body: input }),
    onSuccess: (authResponse) => useAuthStore.getState().setSession(authResponse),
    onError: () => undefined, // shown inline in the form instead of as a toast
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => apiRequest<void>("/auth/logout", { method: "POST" }),
    // Clean up locally even if the request fails (e.g. the server is unreachable).
    onSettled: () => {
      destroySocket();
      useAuthStore.getState().clearSession();
      queryClient.clear();
      void navigate({ to: "/login" });
    },
  });
}

export function useUploadAvatar() {
  return useMutation({
    mutationFn: (imageFile: File) => {
      const formData = new FormData();
      formData.append("file", imageFile);
      return apiRequest<CurrentUserDto>("/users/me/avatar", { method: "POST", body: formData });
    },
    onSuccess: (updatedUser) => useAuthStore.getState().setCurrentUser(updatedUser),
  });
}
