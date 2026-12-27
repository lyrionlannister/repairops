import { centsToAmount, sumCents, toCents } from "@common/utils/money";
import { useCallback, useEffect, useState } from "react";

import { useApiClient } from "@common/hooks/use-api-client";
import { useBranch } from "@common/hooks/use-branch";
import { useCash } from "@commerce/cash/hooks/use-cash";
import { useCustomers } from "@commerce/customers/hooks/use-customers";
import type { RepairNoteRecord } from "../types/repair-notes";
import type { DeliveryPaymentLine } from "../types/repair-note-delivery";
import { apiErrorText } from "@common/utils/api-error";

export const useRepairNoteDelivery = (note: RepairNoteRecord | null, onDelivered: () => void) => {
  const { apiClient } = useApiClient();
  const { workingBranchId } = useBranch();
  const { session, fetchOpenSession } = useCash();
  const { creditBalances, fetchCreditBalance } = useCustomers();

  const [isOpen, setOpen] = useState(false);
  const [advanceCents, setAdvanceCents] = useState(0);
  const [payments, setPayments] = useState<DeliveryPaymentLine[]>([
    { method: "efectivo", amount: "0" },
  ]);
  const [employeeId, setEmployeeId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalCents = toCents(note?.totalValue);
  const balanceCents = Math.max(0, totalCents - advanceCents);
  const balanceAmount = centsToAmount(balanceCents);
  const customerId = note?.customerId ?? null;
  const credit = customerId ? creditBalances[customerId] : undefined;

  const open = useCallback(async () => {
    if (!note) return;
    setError(null);
    setEmployeeId(note.assignedEmployeeId ?? "");
    const [paymentsResponse] = await Promise.all([
      apiClient(`/repair-notes/${note.id}/payments`),
      fetchOpenSession(workingBranchId),
      note.customerId ? fetchCreditBalance(note.customerId) : Promise.resolve(),
    ]);
    const rows = paymentsResponse.ok
      ? ((await paymentsResponse.json()) as Array<{ kind: string; amount: string | number }>)
      : [];
    const paid = sumCents(rows.filter((r) => r.kind === "advance").map((r) => r.amount));
    setAdvanceCents(paid);
    setPayments([
      { method: "efectivo", amount: centsToAmount(Math.max(0, toCents(note.totalValue) - paid)) },
    ]);
    setOpen(true);
  }, [note, apiClient, fetchOpenSession, workingBranchId, fetchCreditBalance]);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (isOpen && payments.length === 1)
      setPayments((prev) => [{ ...prev[0]!, amount: balanceAmount }]);
  }, [balanceAmount, isOpen, payments.length]);

  const paymentsCents = sumCents(payments.map((p) => p.amount));
  const creditCents = sumCents(payments.filter((p) => p.method === "credito").map((p) => p.amount));
  const hasCashPayment = payments.some((p) => p.method !== "credito" && toCents(p.amount) > 0);

  const problem = (() => {
    if (balanceCents === 0) return null;
    if (paymentsCents !== balanceCents)
      return `Los pagos suman ${centsToAmount(paymentsCents)} y el saldo es ${balanceAmount}.`;
    if (creditCents > 0 && !customerId)
      return "Para dejar a crédito la nota debe tener un cliente registrado.";
    if (payments.some((p) => p.method === "credito" && !p.dueDate))
      return "Indica la fecha límite en la que el cliente debe pagar el crédito.";
    if (creditCents > 0 && credit && creditCents > toCents(credit.available))
      return "El crédito supera el disponible del cliente.";
    if (hasCashPayment && !session) return "No hay una caja abierta en esta sucursal para cobrar.";
    if (hasCashPayment && !employeeId) return "Elige quién cobra.";
    return null;
  })();

  const updatePayment = (index: number, patch: Partial<DeliveryPaymentLine>) =>
    setPayments((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const addPayment = () => setPayments((prev) => [...prev, { method: "efectivo", amount: "0" }]);
  const removePayment = (index: number) =>
    setPayments((prev) => prev.filter((_, i) => i !== index));

  const submit = async () => {
    if (!note || problem) return;
    setSaving(true);
    setError(null);
    try {
      const response = await apiClient(`/repair-notes/${note.id}/deliver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payments:
            balanceCents === 0
              ? []
              : payments.map((p) => ({
                  method: p.method,
                  amount: Number(p.amount),
                  dueDate: p.method === "credito" ? p.dueDate : undefined,
                })),
          createdByEmployeeId: employeeId || undefined,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(apiErrorText(data, "No se pudo entregar la nota"));
      }
      setOpen(false);
      onDelivered();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  return {
    open,
    modalProps: {
      isOpen,
      note,
      total: Number(centsToAmount(totalCents)),
      advancePaid: Number(centsToAmount(advanceCents)),
      balance: Number(balanceAmount),
      payments,
      paymentsSum: Number(centsToAmount(paymentsCents)),
      employeeId,
      credit: credit ?? null,
      hasCashSession: Boolean(session),
      hasCashPayment,
      problem,
      error,
      saving,
      onClose: close,
      onEmployeeChange: setEmployeeId,
      onPaymentChange: updatePayment,
      onAddPayment: addPayment,
      onRemovePayment: removePayment,
      onSubmit: submit,
    },
  };
};
