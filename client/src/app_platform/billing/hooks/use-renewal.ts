import { useCallback, useState } from "react";
import type { useBillingAction } from "./use-billing-action";

/** Cancelar, reactivar y pagar lo vencido. */
export const useRenewal = ({ run, pendingId }: ReturnType<typeof useBillingAction>) => {
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const cancelRenewal = useCallback(async () => {
    setConfirmingCancel(false);
    await run(
      "cancel",
      "/billing/renewal/cancel",
      undefined,
      (plan) => plan.cancelAtPeriodEnd || plan.status === "canceled",
    );
  }, [run]);

  const resumeRenewal = useCallback(
    () => run("resume", "/billing/renewal/resume", undefined, (plan) => !plan.cancelAtPeriodEnd),
    [run],
  );

  const payOverdue = useCallback(() => run("pay", "/billing/pending-payment"), [run]);

  return {
    confirmingCancel,
    working: pendingId !== null,
    askCancel: () => setConfirmingCancel(true),
    dismissCancel: () => setConfirmingCancel(false),
    cancelRenewal,
    resumeRenewal,
    payOverdue,
  };
};
