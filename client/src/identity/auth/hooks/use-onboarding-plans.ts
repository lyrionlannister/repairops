import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useApiClient } from "@common/hooks/use-api-client";
import { useBillingAction } from "../../../app_platform/billing/hooks/use-billing-action";
import { billingFailure } from "../../../app_platform/billing/utils/billing-request";
import { afterPlanSelected, isPlanSettled } from "../utils/plan-page-text";
import type { PlanSummary } from "../../../app_platform/billing/types/plan";
import type { BillingInterval, CurrentPlan, PlanOption } from "../types/onboarding-plan";

export const useOnboardingPlans = () => {
  const { apiClient } = useApiClient();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [currentPlan, setCurrentPlan] = useState<CurrentPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const lastPlan = useRef<PlanSummary | null>(null);
  const billing = useBillingAction(
    useCallback((plan: PlanSummary) => {
      lastPlan.current = plan;
    }, []),
  );
  const { run, report } = billing;

  useEffect(() => {
    let active = true;
    (async () => {
      const [response, currentRes] = await Promise.all([
        apiClient("/billing/public-plans"),
        apiClient("/billing/plan"),
      ]);
      if (!active) return;
      if (response.ok) setPlans(await response.json());
      else report(await billingFailure(response));
      if (currentRes.ok) setCurrentPlan(await currentRes.json());
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [apiClient, report]);

  const toggleInterval = useCallback(() => {
    setInterval((prev) => (prev === "month" ? "year" : "month"));
  }, []);

  const changingPlan = currentPlan !== null && currentPlan.plan !== null;

  const selectPlan = useCallback(
    async (planKey: PlanOption["key"]) => {
      const result = await run(
        planKey,
        "/billing/select-plan",
        { planKey, billingInterval: interval },
        isPlanSettled(changingPlan),
      );
      if (result === "done" && lastPlan.current)
        navigate(afterPlanSelected(changingPlan, lastPlan.current));
    },
    [run, interval, navigate, changingPlan],
  );

  return {
    changingPlan,
    currentStatus: currentPlan?.status ?? null,
    currency: currentPlan?.currency ?? "COP",
    plans,
    interval,
    toggleInterval,
    loading,
    selectingKey: billing.pendingId,
    billing,
    selectPlan,
  };
};
