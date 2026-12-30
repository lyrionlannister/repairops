import { useCallback, useEffect, useRef, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type {
  BillingFailure,
  BillingGoal,
  BillingProgress,
  PollOutcome,
} from "../types/billing-action";
import type { PlanSummary } from "../types/plan";
import { judgeFor } from "../utils/billing-goal";
import { pollPlan } from "../utils/billing-progress";
import { postBilling } from "../utils/billing-request";

/**
 * Órdenes de cobro de una pantalla: las envía, sigue el plan mientras se procesan y recoge
 * lo que la pantalla debe mostrar (resultado, perfil fiscal pendiente o cobros no
 * disponibles). Al desmontar deja de consultar.
 *
 * @param onPlan Recibe cada plan que se consulta.
 */
export const useBillingAction = (onPlan?: (plan: PlanSummary) => void) => {
  const { apiClient } = useApiClient();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<BillingProgress>("idle");
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const planListener = useRef(onPlan);

  useEffect(() => {
    planListener.current = onPlan;
  }, [onPlan]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const report = useCallback((failure: BillingFailure) => {
    if (failure.kind === "fiscal_profile_required") setNeedsProfile(true);
    else if (failure.kind === "unavailable") setUnavailable(true);
    else setError(failure.message);
  }, []);

  const fetchPlan = useCallback(async (): Promise<PlanSummary | null> => {
    const response = await apiClient("/billing/plan").catch(() => null);
    if (!response?.ok) return null;
    const plan = (await response.json()) as PlanSummary;
    if (mounted.current) planListener.current?.(plan);
    return plan;
  }, [apiClient]);

  const watch = useCallback(
    async (goal: BillingGoal, before: PlanSummary | null): Promise<PollOutcome> => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      setProgress("processing");
      const outcome = await pollPlan({
        signal: current.signal,
        fetchPlan,
        judge: judgeFor(goal, before),
      });
      if (outcome.status === "aborted") return outcome;
      setCheckoutUrl(outcome.status === "checkout" ? outcome.url : null);
      setMessage("message" in outcome ? outcome.message : null);
      setProgress(outcome.status);
      return outcome;
    },
    [fetchPlan],
  );

  /**
   * @param id Nombra la acción para marcar su botón mientras dura.
   * @returns `null` si la orden no se aceptó o la pantalla se cerró.
   */
  const run = useCallback(
    async (
      id: string,
      path: string,
      goal: BillingGoal,
      body?: object,
    ): Promise<PollOutcome | null> => {
      setPendingId(id);
      setError(null);
      setMessage(null);
      setCheckoutUrl(null);
      setProgress("idle");
      const before = await fetchPlan();
      const result = await postBilling(apiClient, path, body);
      if (!mounted.current) return null;
      if (result.kind !== "ok") {
        report(result);
        setPendingId(null);
        return null;
      }
      const outcome = await watch(goal, before);
      if (outcome.status !== "aborted") setPendingId(null);
      return outcome;
    },
    [apiClient, fetchPlan, report, watch],
  );

  return {
    run,
    watch,
    report,
    pendingId,
    busy: pendingId !== null,
    progress,
    checkoutUrl,
    message,
    needsProfile,
    unavailable,
    error,
    closeProfile: useCallback(() => setNeedsProfile(false), []),
  };
};
