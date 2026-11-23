import { create } from 'zustand';

interface RealtimeState {
  connected: boolean;
  /** conversationId -> userIds currently typing */
  typing: Record<string, string[]>;
  online: Record<string, boolean>;
  setConnected: (connected: boolean) => void;
  setTyping: (conversationId: string, userId: string, isTyping: boolean) => void;
  setOnline: (userId: string, online: boolean) => void;
}

export const useRealtime = create<RealtimeState>()((set) => ({
  connected: false,
  typing: {},
  online: {},
  setConnected: (connected) => set({ connected }),
  setTyping: (conversationId, userId, isTyping) =>
    set((s) => {
      const current = s.typing[conversationId] ?? [];
      const next = isTyping
        ? [...new Set([...current, userId])]
        : current.filter((id) => id !== userId);
      return { typing: { ...s.typing, [conversationId]: next } };
    }),
  setOnline: (userId, online) => set((s) => ({ online: { ...s.online, [userId]: online } })),
}));
