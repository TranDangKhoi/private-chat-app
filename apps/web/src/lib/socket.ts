import type { ClientToServerEvents, ServerToClientEvents } from "@chat/shared";
import { io, type Socket } from "socket.io-client";
import { useAuthStore } from "@/stores/auth";
import { API_URL } from "./env";

export type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let chatSocket: ChatSocket | null = null;

/** Lazily-created singleton. `auth` is a callback so every (re)connect sends the latest token. */
export function getSocket(): ChatSocket {
  if (!chatSocket) {
    const socketOptions = {
      autoConnect: false,
      transports: ["websocket"],
      withCredentials: true,
      auth: (sendAuthPayload: (authPayload: object) => void) =>
        sendAuthPayload({ token: useAuthStore.getState().accessToken }),
    };
    chatSocket = API_URL ? io(API_URL, socketOptions) : io(socketOptions);
  }
  return chatSocket;
}

/** Disconnects and forgets the socket (used on logout). */
export function destroySocket() {
  chatSocket?.removeAllListeners();
  chatSocket?.disconnect();
  chatSocket = null;
}
