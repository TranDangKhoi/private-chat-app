import type { AuthResponse, LoginInput, Me, RegisterInput } from '@chat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { api } from '@/lib/api';
import { destroySocket } from '@/lib/socket';
import { useAuth } from '@/stores/auth';

export function useLogin() {
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<AuthResponse>('/auth/login', { method: 'POST', body: input }),
    onSuccess: (res) => useAuth.getState().setSession(res),
    onError: () => undefined, // shown inline in the form
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      api<AuthResponse>('/auth/register', { method: 'POST', body: input }),
    onSuccess: (res) => useAuth.getState().setSession(res),
    onError: () => undefined,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      destroySocket();
      useAuth.getState().clear();
      qc.clear();
      void navigate({ to: '/login' });
    },
  });
}

export function useUploadAvatar() {
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return api<Me>('/users/me/avatar', { method: 'POST', body });
    },
    onSuccess: (me) => useAuth.getState().setUser(me),
  });
}
