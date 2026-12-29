import { useCallback, useEffect, useRef, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { BillingFailure, BillingProgress, PollResult } from "../types/billing-action";
import type { PlanSummary } from "../types/plan";
import { pollPlan } from "../utils/billing-progress";
import { postBilling } from "../utils/billing-request";

/**
 * Órdenes de cobro de una pantalla: las envía, sigue el plan mientras se procesan y recoge
 * lo que la pantalla debe mostrar (perfil fiscal pendiente, cobros no disponibles o error).
 *
 * @param onPlan Recibe cada plan consultado mientras se sigue una orden.
 */
export const useBillingAction = (onPlan?: (plan: PlanSummary) => void) => {
  const { apiClient } = useApiClient();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<BillingProgress>("idle");
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const planListener = useRef(onPlan);

  useEffect(() => {
    planListener.current = onPlan;
  }, [onPlan]);

  useEffect(() => () => controller.current?.abort(), []);

  const report = useCallback((failure: BillingFailure) => {
    if (failure.kind === "fiscal_profile_required") setNeedsProfile(true);
    else if (failure.kind === "unavailable") setUnavailable(true);
    else setError(failure.message);
  }, []);

  const watch = useCallback(
    async (isDone?: (plan: PlanSummary) => boolean): Promise<PollResult> => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      setProgress("processing");
      const result = await pollPlan({
        signal: current.signal,
        isDone,
        fetchPlan: async () => {
          const response = await apiClient("/billing/plan");
          if (!response.ok) return null;
          const plan = (await response.json()) as PlanSummary;
          if (!current.signal.aborted) {
            setCheckoutUrl(plan.checkoutUrl);
            planListener.current?.(plan);
          }
          return plan;
        },
      });
      if (result !== "aborted") setProgress(result);
      return result;
    },
    [apiClient],
  );

  /**
   * @param id Nombra la acción para marcar su botón mientras dura.
   * @returns `null` si la orden no se aceptó.
   */
  const run = useCallback(
    async (
      id: string,
      path: string,
      body?: object,
      isDone?: (plan: PlanSummary) => boolean,
    ): Promise<PollResult | null> => {
      setPendingId(id);
      setError(null);
      setCheckoutUrl(null);
      const result = await postBilling(apiClient, path, body);
      if (result.kind !== "ok") {
        report(result);
        setPendingId(null);
        return null;
      }
      const settled = await watch(isDone);
      if (settled !== "aborted") setPendingId(null);
      return settled;
    },
    [apiClient, report, watch],
  );

  return {
    run,
    watch,
    report,
    pendingId,
    busy: pendingId !== null,
    progress,
    checkoutUrl,
    needsProfile,
    unavailable,
    error,
    clearError: useCallback(() => setError(null), []),
    closeProfile: useCallback(() => setNeedsProfile(false), []),
  };
};
