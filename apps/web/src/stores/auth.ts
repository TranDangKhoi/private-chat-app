import type { AuthResponse, CurrentUserDto } from "@chat/shared";
import { create } from "zustand";

interface AuthState {
  /** Kept in memory only. The long-lived refresh token is an httpOnly cookie. */
  accessToken: string | null;
  currentUser: CurrentUserDto | null;
  setSession: (authResponse: AuthResponse) => void;
  setCurrentUser: (currentUser: CurrentUserDto) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  accessToken: null,
  currentUser: null,
  setSession: ({ accessToken, user }) => set({ accessToken, currentUser: user }),
  setCurrentUser: (currentUser) => set({ currentUser }),
  clearSession: () => set({ accessToken: null, currentUser: null }),
}));

export const isAuthenticated = () => useAuthStore.getState().accessToken !== null;
