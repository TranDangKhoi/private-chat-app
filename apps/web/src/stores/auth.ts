import type { AuthResponse, Me } from '@chat/shared';
import { create } from 'zustand';

interface AuthState {
  /** Kept in memory only. The long-lived refresh token is an httpOnly cookie. */
  accessToken: string | null;
  user: Me | null;
  setSession: (res: AuthResponse) => void;
  setUser: (user: Me) => void;
  clear: () => void;
}

export const useAuth = create<AuthState>()((set) => ({
  accessToken: null,
  user: null,
  setSession: ({ accessToken, user }) => set({ accessToken, user }),
  setUser: (user) => set({ user }),
  clear: () => set({ accessToken: null, user: null }),
}));

export const isAuthenticated = () => useAuth.getState().accessToken !== null;
