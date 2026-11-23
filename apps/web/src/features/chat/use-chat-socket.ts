import type { ServerToClientEvents } from '@chat/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { refreshAccessToken } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { useAuth } from '@/stores/auth';
import { useRealtime } from '@/stores/realtime';
import { applyIncomingMessage, chatKeys } from './api';

const TYPING_TTL_MS = 6_000;

/** Connects the socket for the lifetime of the authenticated layout and syncs events into the cache. */
export function useChatSocket() {
  const qc = useQueryClient();
  const { conversationId } = useParams({ strict: false });
  const activeRef = useRef(conversationId);
  useEffect(() => {
    activeRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    const socket = getSocket();
    const { setConnected, setTyping, setOnline } = useRealtime.getState();
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    const onConnect = () => {
      setConnected(true);
      // Catch up on anything missed while disconnected.
      void qc.invalidateQueries({ queryKey: chatKeys.conversations });
      void qc.invalidateQueries({ queryKey: ['messages'] });
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = async (err: Error) => {
      if (err.message !== 'Unauthorized') return;
      if (await refreshAccessToken()) socket.connect();
    };

    const onMessage: ServerToClientEvents['message:new'] = (message) => {
      applyIncomingMessage(qc, message, {
        meId: useAuth.getState().user?.id,
        activeConversationId: activeRef.current,
      });
      setTyping(message.conversationId, message.sender.id, false);
    };

    const onTyping: ServerToClientEvents['typing:update'] = (e) => {
      const key = `${e.conversationId}:${e.userId}`;
      clearTimeout(typingTimers.get(key));
      setTyping(e.conversationId, e.userId, e.isTyping);
      if (e.isTyping) {
        typingTimers.set(
          key,
          setTimeout(() => setTyping(e.conversationId, e.userId, false), TYPING_TTL_MS),
        );
      }
    };

    const onPresence: ServerToClientEvents['presence:update'] = ({ userId, online }) =>
      setOnline(userId, online);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('message:new', onMessage);
    socket.on('typing:update', onTyping);
    socket.on('presence:update', onPresence);
    socket.connect();

    return () => {
      typingTimers.forEach(clearTimeout);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('message:new', onMessage);
      socket.off('typing:update', onTyping);
      socket.off('presence:update', onPresence);
      socket.disconnect();
    };
  }, [qc]);
}
