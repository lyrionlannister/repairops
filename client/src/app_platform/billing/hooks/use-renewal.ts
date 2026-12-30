import { useCallback, useState } from "react";
import { cancelGoal, payGoal, resumeRenewalGoal } from "../utils/billing-goal";
import type { useBillingAction } from "./use-billing-action";

/** Cancelar, reactivar y pagar lo vencido. */
export const useRenewal = ({ run, pendingId }: ReturnType<typeof useBillingAction>) => {
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const cancelRenewal = useCallback(async () => {
    setConfirmingCancel(false);
    await run("cancel", "/billing/renewal/cancel", cancelGoal);
  }, [run]);

  const resumeRenewal = useCallback(
    () => run("resume", "/billing/renewal/resume", resumeRenewalGoal),
    [run],
  );

  const payOverdue = useCallback(() => run("pay", "/billing/pending-payment", payGoal), [run]);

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
