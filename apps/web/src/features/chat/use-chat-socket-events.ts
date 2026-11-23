import type { ServerToClientEvents } from "@chat/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { refreshAccessToken } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/auth";
import { useRealtimeStore } from "@/stores/realtime";
import { applyIncomingMessage, chatQueryKeys, setMessageReactions } from "./chat-queries";

/** Hide a "typing…" indicator if no update arrives for this long (e.g. the sender went offline). */
const TYPING_INDICATOR_TIMEOUT_MS = 6_000;

/**
 * Connects the socket for the lifetime of the signed-in layout and syncs server events
 * into the query cache and the realtime store.
 */
export function useChatSocketEvents() {
  const queryClient = useQueryClient();
  const { conversationId: openConversationId } = useParams({ strict: false });
  const openConversationIdRef = useRef(openConversationId);
  useEffect(() => {
    openConversationIdRef.current = openConversationId;
  }, [openConversationId]);

  useEffect(() => {
    const socket = getSocket();
    const { setSocketConnected, setUserTyping, setUserOnline } = useRealtimeStore.getState();
    const typingTimeoutByKey = new Map<string, ReturnType<typeof setTimeout>>();

    const handleConnect = () => {
      setSocketConnected(true);
      // Catch up on anything missed while disconnected.
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversationList });
      void queryClient.invalidateQueries({ queryKey: chatQueryKeys.allMessages });
    };
    const handleDisconnect = () => setSocketConnected(false);
    const handleConnectError = async (error: Error) => {
      if (error.message !== "Unauthorized") return;
      const newAccessToken = await refreshAccessToken();
      if (newAccessToken) socket.connect();
    };

    const handleNewMessage: ServerToClientEvents["message:new"] = (message) => {
      applyIncomingMessage(queryClient, message, {
        currentUserId: useAuthStore.getState().currentUser?.id,
        openConversationId: openConversationIdRef.current,
      });
      setUserTyping(message.conversationId, message.sender.id, false);
    };

    const handleReactionUpdate: ServerToClientEvents["reaction:update"] = (update) =>
      setMessageReactions(queryClient, update);

    const handleTypingUpdate: ServerToClientEvents["typing:update"] = ({
      conversationId,
      userId,
      isTyping,
    }) => {
      const timeoutKey = `${conversationId}:${userId}`;
      clearTimeout(typingTimeoutByKey.get(timeoutKey));
      setUserTyping(conversationId, userId, isTyping);
      if (isTyping) {
        typingTimeoutByKey.set(
          timeoutKey,
          setTimeout(
            () => setUserTyping(conversationId, userId, false),
            TYPING_INDICATOR_TIMEOUT_MS,
          ),
        );
      }
    };

    const handlePresenceUpdate: ServerToClientEvents["presence:update"] = ({ userId, isOnline }) =>
      setUserOnline(userId, isOnline);

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("message:new", handleNewMessage);
    socket.on("reaction:update", handleReactionUpdate);
    socket.on("typing:update", handleTypingUpdate);
    socket.on("presence:update", handlePresenceUpdate);
    socket.connect();

    return () => {
      typingTimeoutByKey.forEach(clearTimeout);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("message:new", handleNewMessage);
      socket.off("reaction:update", handleReactionUpdate);
      socket.off("typing:update", handleTypingUpdate);
      socket.off("presence:update", handlePresenceUpdate);
      socket.disconnect();
    };
  }, [queryClient]);
}
