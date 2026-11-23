import type { ClientToServerEvents, ServerToClientEvents } from '@chat/shared';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/stores/auth';
import { API_URL } from './env';

export type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: ChatSocket | null = null;

/** Lazily-created singleton. `auth` is a callback so every (re)connect sends the latest token. */
export function getSocket(): ChatSocket {
  if (!socket) {
    const options = {
      autoConnect: false,
      transports: ['websocket'],
      withCredentials: true,
      auth: (cb: (data: object) => void) => cb({ token: useAuth.getState().accessToken }),
    };
    socket = API_URL ? io(API_URL, options) : io(options);
  }
  return socket;
}

export function destroySocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
