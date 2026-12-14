import { useCallback, useEffect, useMemo, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { readApiError } from "@common/utils/api-error";
import { queueLabel } from "../utils/labels";
import type { FailedJob, FailedJobsPage, QueueSummary } from "../types/monitoring";

// La foto en vivo trae el conteo de fallidos por cola: cuando cambia en la cola elegida
// se vuelve a pedir la página, sin consultar la lista en cada muestra.
export const useFailedJobs = (queues: QueueSummary[] | null) => {
  const { apiClient } = useApiClient();
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FailedJobsPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState<FailedJob | null>(null);
  const [retrying, setRetrying] = useState(false);

  const queue =
    selected || queues?.find((item) => item.failed > 0)?.name || queues?.[0]?.name || "";
  const failedCount = queues?.find((item) => item.name === queue)?.failed ?? 0;

  const options = useMemo(
    () =>
      (queues ?? []).map((item) => ({
        value: item.name,
        label: `${queueLabel(item.name)} (${item.failed})`,
      })),
    [queues],
  );

  const fetchPage = useCallback(async () => {
    if (!queue) return;
    setLoading(true);
    try {
      const response = await apiClient(
        `/platform/monitoring/queues/${encodeURIComponent(queue)}/failed?page=${page}`,
      );
      if (!response.ok)
        throw new Error(await readApiError(response, "Error al cargar los fallidos"));
      setData((await response.json()) as FailedJobsPage);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [apiClient, queue, page]);

  useEffect(() => {
    void fetchPage();
  }, [fetchPage, failedCount]);

  const selectQueue = useCallback((value: string) => {
    setSelected(value);
    setPage(1);
    setSuccess(null);
  }, []);

  const confirmRetry = useCallback(async () => {
    if (!pending || !queue) return;
    setRetrying(true);
    setSuccess(null);
    try {
      const response = await apiClient(
        `/platform/monitoring/queues/${encodeURIComponent(queue)}/failed/${encodeURIComponent(pending.id)}/retry`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(await readApiError(response, "Error al reintentar el trabajo"));
      }
      setSuccess(`${pending.name} volvió a la cola ${queueLabel(queue)}.`);
      setError(null);
      setPending(null);
      await fetchPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
      setPending(null);
    } finally {
      setRetrying(false);
    }
  }, [apiClient, pending, queue, fetchPage]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return {
    queue,
    options,
    jobs: data?.queue === queue ? data.jobs : [],
    total: data?.queue === queue ? data.total : 0,
    page,
    totalPages,
    loading,
    error,
    success,
    pending,
    retrying,
    selectQueue,
    setPage,
    askRetry: setPending,
    cancelRetry: () => setPending(null),
    confirmRetry,
  };
};
