import { useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { WompiCardAttempt } from "../types/wompi";
import { THREE_DS_POLL_MS } from "../utils/three-ds";

// Pregunta al API cada pocos segundos hasta que la tarjeta deje de estar
// pendiente. El vencimiento (5 min) lo decide el servidor.
export const useCardAttempt = (onResolved: () => Promise<void>) => {
  const { apiClient } = useApiClient();
  const [attempt, setAttempt] = useState<WompiCardAttempt | null>(null);
  const pendingId = attempt?.status === "pending" ? attempt.id : null;

  useEffect(() => {
    if (!pendingId) return;
    let active = true;
    let timer = 0;
    const poll = async () => {
      const response = await apiClient(`/billing/wompi/payment-source/attempts/${pendingId}`).catch(
        () => null,
      );
      const next = response?.ok ? ((await response.json()) as WompiCardAttempt) : null;
      if (!active) return;
      if (next) setAttempt(next);
      if (next && next.status !== "pending") await onResolved();
      else timer = window.setTimeout(poll, THREE_DS_POLL_MS);
    };
    timer = window.setTimeout(poll, THREE_DS_POLL_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [apiClient, pendingId, onResolved]);

  return { attempt, setAttempt };
};
