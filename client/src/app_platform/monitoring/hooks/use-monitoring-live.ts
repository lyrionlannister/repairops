import { useCallback, useEffect, useRef, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { readApiError } from "@common/utils/api-error";
import { socketUrl } from "@common/utils/socket-url";
import { appendUsageSample } from "../utils/usage";
import type {
  LiveStatus,
  MonitoringSnapshotEvent,
  SystemReport,
  UsageSample,
} from "../types/monitoring";

const RECONNECT_DELAY_MS = 3_000;
const FALLBACK_POLL_MS = 15_000;
// 4401/4403: sesión o permiso inválidos; reintentar solo repetiría el rechazo.
const FATAL_CLOSE_CODES = new Set([4401, 4403]);

// La API empuja la foto cada 5 s por /ws/monitoring mientras la página está abierta.
// Si el socket cae, se consulta GET /platform/monitoring/system cada 15 s (solo con la
// pestaña visible) hasta que reconecte.
export const useMonitoringLive = () => {
  const { apiClient } = useApiClient();
  const [report, setReport] = useState<SystemReport | null>(null);
  const [history, setHistory] = useState<UsageSample[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const liveRef = useRef(false);
  const receivedRef = useRef(false);

  const receive = useCallback((next: SystemReport) => {
    receivedRef.current = true;
    setReport(next);
    setHistory((current) => appendUsageSample(current, next));
    setError(null);
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const response = await apiClient("/platform/monitoring/system");
      if (!response.ok) throw new Error(await readApiError(response, "Error al cargar el estado"));
      receive((await response.json()) as SystemReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    }
  }, [apiClient, receive]);

  useEffect(() => {
    const url = socketUrl("/ws/monitoring");
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const connect = (target: string) => {
      socket = new WebSocket(target);
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as MonitoringSnapshotEvent;
          if (data.type !== "monitoring:snapshot") return;
          liveRef.current = true;
          setLiveStatus("live");
          receive(data.report);
        } catch {
          // Mensaje no reconocido: se ignora en vez de tumbar el socket.
        }
      };
      socket.onclose = (event) => {
        liveRef.current = false;
        setLiveStatus("offline");
        if (!receivedRef.current) void fetchSnapshot();
        if (!stopped && !FATAL_CLOSE_CODES.has(event.code)) {
          reconnectTimer = setTimeout(() => connect(target), RECONNECT_DELAY_MS);
        }
      };
    };

    if (url) connect(url);
    else {
      setLiveStatus("offline");
      void fetchSnapshot();
    }

    const poll = setInterval(() => {
      if (!liveRef.current && document.visibilityState === "visible") void fetchSnapshot();
    }, FALLBACK_POLL_MS);

    return () => {
      stopped = true;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [fetchSnapshot, receive]);

  return { report, history, liveStatus, error };
};
