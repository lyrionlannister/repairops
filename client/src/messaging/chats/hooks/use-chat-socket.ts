import { useEffect, useRef } from "react";
import { chatSocketUrl } from "../utils/chat-socket-url";
import type { ChatMessageEvent } from "../types/chats-socket";
import { tryRefreshSession } from "../../../core/common/hooks/use-api-client";

const RECONNECT_DELAY_MS = 3000;

// Un socket por hook: use-messages y use-conversations se suscriben cada uno
// al suyo. La cookie de sesion viaja sola en el handshake (mismo criterio que
// useApiClient: httpOnly, sameSite=strict same-site), no hay token que pasar.
export function useChatSocket(onMessage: (event: ChatMessageEvent) => void): void {
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;

  useEffect(() => {
    const url = chatSocketUrl();
    if (!url) return;

    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const connect = () => {
      socket = new WebSocket(url);
      socket.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data as string) as ChatMessageEvent;
          if (data.type === "chat:message") handlerRef.current(data);
        } catch {
          // Mensaje no reconocido: se ignora en vez de tumbar el socket.
        }
      };
      socket.onclose = (event) => {
        if (stopped) return;
        // 4403: le quitaron el permiso de chats o lo desactivaron (OWASP
        // M3); reconectar en loop no lo devuelve, la vista HTTP ya refleja
        // el acceso real.
        if (event.code === 4403) return;
        // 4401: expiró el access token del handshake; renovar la cookie de
        // sesión antes de reconectar o el handshake vuelve a fallar.
        if (event.code === 4401) {
          void tryRefreshSession().then(() => {
            if (!stopped) reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
          });
          return;
        }
        reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
      };
    };

    connect();

    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);
}
