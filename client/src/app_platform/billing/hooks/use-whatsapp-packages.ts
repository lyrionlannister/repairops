import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useApiClient } from "@common/hooks/use-api-client";
import { usePermissions } from "@common/hooks/use-permissions";
import type { PlanSummary } from "../types/plan";
import type { WhatsappPackageOption, WhatsappPackageSize } from "../types/whatsapp-package";
import { billingFailure } from "../utils/billing-request";
import { useBillingAction } from "./use-billing-action";

export const useWhatsappPackages = () => {
  const { apiClient } = useApiClient();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const canRead = can("billing.read");
  const canManage = can("billing.manage");
  const [packages, setPackages] = useState<WhatsappPackageOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [country, setCountry] = useState<PlanSummary["country"]>("CO");
  const billing = useBillingAction(
    useCallback((plan: PlanSummary) => setCountry(plan.country), []),
  );
  const { run, report, pendingId } = billing;

  useEffect(() => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    let active = true;
    void (async () => {
      const response = await apiClient("/billing/whatsapp-packages").catch(() => null);
      if (!active) return;
      if (response?.ok) setPackages(await response.json());
      else if (response) report(await billingFailure(response));
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [apiClient, canRead, report]);

  const buyPackage = useCallback(
    (size: WhatsappPackageSize) =>
      run(String(size), `/billing/whatsapp-packages/${size}/checkout`, {
        kind: "purchase",
        itemCode: `whatsapp-${size}`,
      }),
    [run],
  );

  const openSubscription = useCallback(() => {
    navigate("/platform/subscription");
  }, [navigate]);

  return {
    visible: canRead,
    canManage,
    packages,
    loading,
    buyingSize: pendingId === null ? null : (Number(pendingId) as WhatsappPackageSize),
    billing,
    country,
    buyPackage,
    openSubscription,
  };
};
