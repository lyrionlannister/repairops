import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { ExtraKind, ExtraOption } from "../types/extra";
import { billingFailure } from "../utils/billing-request";
import { parseQuantity } from "../utils/extras";
import type { useBillingAction } from "./use-billing-action";

export const useExtras = ({ run, report, pendingId }: ReturnType<typeof useBillingAction>) => {
  const { apiClient } = useApiClient();
  const [options, setOptions] = useState<ExtraOption[]>([]);
  const [kind, setKind] = useState<ExtraKind>("user");
  const [quantity, setQuantity] = useState("1");

  useEffect(() => {
    let active = true;
    void (async () => {
      const response = await apiClient("/billing/extras").catch(() => null);
      if (!response || !active) return;
      if (response.ok) setOptions(await response.json());
      else report(await billingFailure(response));
    })();
    return () => {
      active = false;
    };
  }, [apiClient, report]);

  const buy = useCallback(async () => {
    const amount = parseQuantity(quantity);
    if (amount === null) return;
    await run(
      "extras",
      "/billing/extras/checkout",
      { kind: "purchase", itemCode: `extra-${kind}` },
      { kind, quantity: amount },
    );
  }, [run, kind, quantity]);

  return { options, kind, quantity, busy: pendingId !== null, setKind, setQuantity, buy };
};
