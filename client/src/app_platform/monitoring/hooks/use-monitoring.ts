import { useCallback, useEffect, useRef, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { readApiError } from "@common/utils/api-error";
import type { FailedJobsPage, QueueSummary, SystemReport } from "../types/monitoring";

// Refresco por polling; se pausa con la pestaña oculta para no golpear el API.
export const MONITORING_POLL_MS = 15000;

// Solo admin de plataforma (platform.monitoring.read/manage en la API).
export const useMonitoring = () => {
  const { apiClient } = useApiClient();
  const [system, setSystem] = useState<SystemReport | null>(null);
  const [queues, setQueues] = useState<QueueSummary[]>([]);
  const [failedByQueue, setFailedByQueue] = useState<Record<string, FailedJobsPage>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const inFlight = useRef(false);

  const fetchFailed = useCallback(
    async (queue: string, page: number) => {
      const response = await apiClient(
        `/platform/monitoring/queues/${encodeURIComponent(queue)}/failed?page=${page}`,
      );
      if (!response.ok) throw new Error(await readApiError(response, "Error al cargar fallidos"));
      const data = (await response.json()) as FailedJobsPage;
      setFailedByQueue((current) => ({ ...current, [queue]: data }));
    },
    [apiClient],
  );

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const [systemResponse, queuesResponse] = await Promise.all([
        apiClient("/platform/monitoring/system"),
        apiClient("/platform/monitoring/queues"),
      ]);
      if (!systemResponse.ok) {
        throw new Error(await readApiError(systemResponse, "Error al cargar el estado"));
      }
      if (!queuesResponse.ok) {
        throw new Error(await readApiError(queuesResponse, "Error al cargar las colas"));
      }
      setSystem((await systemResponse.json()) as SystemReport);
      const queueData = (await queuesResponse.json()) as { queues: QueueSummary[] };
      setQueues(queueData.queues);
      setError(null);
      await Promise.all(
        queueData.queues
          .filter((queue) => queue.failed > 0)
          .map((queue) => fetchFailed(queue.name, 1)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [apiClient, fetchFailed]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, MONITORING_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const retry = useCallback(
    async (queue: string, jobId: string) => {
      setRetryingId(jobId);
      try {
        const response = await apiClient(
          `/platform/monitoring/queues/${encodeURIComponent(queue)}/failed/${encodeURIComponent(jobId)}/retry`,
          { method: "POST" },
        );
        if (!response.ok) {
          throw new Error(await readApiError(response, "Error al reintentar el trabajo"));
        }
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
      } finally {
        setRetryingId(null);
      }
    },
    [apiClient, refresh],
  );

  return { system, queues, failedByQueue, loading, error, retryingId, refresh, fetchFailed, retry };
};
