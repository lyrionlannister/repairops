import { useCallback, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { WompiPendingPayment } from "../types/wompi";

export const useWompiRenewal = (reload: () => Promise<void>) => {
  const { apiClient } = useApiClient();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [working, setWorking] = useState(false);

  const post = useCallback(
    async (endpoint: string): Promise<Response | null> => {
      setWorking(true);
      try {
        return await apiClient(endpoint, { method: "POST" });
      } catch {
        return null;
      } finally {
        setWorking(false);
      }
    },
    [apiClient],
  );

  const cancelRenewal = useCallback(async () => {
    await post("/billing/wompi/renewal/cancel");
    setConfirmingCancel(false);
    await reload();
  }, [post, reload]);

  const resumeRenewal = useCallback(async () => {
    await post("/billing/wompi/renewal/resume");
    await reload();
  }, [post, reload]);

  const payOverdue = useCallback(async () => {
    const response = await post("/billing/wompi/pending-payment");
    const body = response?.ok
      ? ((await response.json()) as { pendingPayment: WompiPendingPayment | null })
      : null;
    if (body?.pendingPayment) window.location.href = body.pendingPayment.checkoutUrl;
    else await reload();
  }, [post, reload]);

  return {
    confirmingCancel,
    working,
    askCancel: () => setConfirmingCancel(true),
    dismissCancel: () => setConfirmingCancel(false),
    cancelRenewal,
    resumeRenewal,
    payOverdue,
  };
};
