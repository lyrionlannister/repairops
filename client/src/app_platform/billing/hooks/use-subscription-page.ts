import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useApiClient } from "@common/hooks/use-api-client";
import { usePermissions } from "@common/hooks/use-permissions";
import type { PlanSummary } from "../types/plan";
import { returnNotice } from "../utils/subscription";
import { useBillingAction } from "./use-billing-action";
import { useRenewal } from "./use-renewal";

export const useSubscriptionPage = () => {
  const { apiClient } = useApiClient();
  const { can } = usePermissions();
  const [searchParams] = useSearchParams();
  const [summary, setSummary] = useState<PlanSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const billing = useBillingAction(setSummary);
  const renewal = useRenewal(billing);
  const resumed = useRef(false);
  const { watch } = billing;

  const load = useCallback(async () => {
    try {
      const response = await apiClient("/billing/plan");
      setSummary(response.ok ? ((await response.json()) as PlanSummary) : null);
    } catch {
      setLoadError("No se pudo cargar tu suscripción. Actualiza la página.");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void load();
  }, [load]);

  /* Al volver a la página con una orden en curso se retoma su seguimiento, una sola vez. */
  useEffect(() => {
    if (resumed.current || !summary) return;
    resumed.current = true;
    if (summary.processing && summary.pendingCharges.length === 0)
      void watch({ kind: "resume" }, summary);
  }, [summary, watch]);

  return {
    summary,
    loading,
    canManage: can("billing.manage"),
    /* El plan de la plataforma no se cobra. */
    billable: summary !== null && summary.plan?.key !== "platform",
    billing,
    renewal,
    error: loadError ?? billing.error,
    notice: returnNotice(searchParams),
  };
};
