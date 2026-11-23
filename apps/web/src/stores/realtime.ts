import { create } from "zustand";

interface RealtimeState {
  isSocketConnected: boolean;
  /** conversationId -> ids of the users currently typing in it */
  typingUserIdsByConversationId: Record<string, string[]>;
  /** userId -> whether that user currently has an open connection */
  isOnlineByUserId: Record<string, boolean>;
  setSocketConnected: (isConnected: boolean) => void;
  setUserTyping: (conversationId: string, userId: string, isTyping: boolean) => void;
  setUserOnline: (userId: string, isOnline: boolean) => void;
}

export const useRealtimeStore = create<RealtimeState>()((set) => ({
  isSocketConnected: false,
  typingUserIdsByConversationId: {},
  isOnlineByUserId: {},
  setSocketConnected: (isSocketConnected) => set({ isSocketConnected }),
  setUserTyping: (conversationId, userId, isTyping) =>
    set((state) => {
      const typingUserIds = state.typingUserIdsByConversationId[conversationId] ?? [];
      const updatedTypingUserIds = isTyping
        ? [...new Set([...typingUserIds, userId])]
        : typingUserIds.filter((typingUserId) => typingUserId !== userId);
      return {
        typingUserIdsByConversationId: {
          ...state.typingUserIdsByConversationId,
          [conversationId]: updatedTypingUserIds,
        },
      };
    }),
  setUserOnline: (userId, isOnline) =>
    set((state) => ({ isOnlineByUserId: { ...state.isOnlineByUserId, [userId]: isOnline } })),
}));
