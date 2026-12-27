import { useIdempotencyKey } from "@common/hooks/use-idempotency-key";
import { centsToAmount, lineCents, percentCents, sumCents } from "@common/utils/money";
import { useEffect, useState } from "react";
import type { InventoryItem } from "../types/inventory";
import type { SaleLineItem, SalePaymentLine } from "../types/sale-cart";

const emptyLine: SaleLineItem = { inventoryItemId: "", quantity: "1", unitPrice: "" };
const emptyPayment = (amount: string): SalePaymentLine => ({
  method: "efectivo",
  amount,
  providerReference: "",
  providerAuthorizationCode: "",
  dueDate: "",
});

export const useSaleCart = ({
  taxRatePercent,
  isOnline,
  customerId,
}: {
  taxRatePercent: number;
  isOnline: boolean;
  customerId: string;
}) => {
  // El IVA no se asume: el cajero lo marca por venta.
  const [applyTax, setApplyTax] = useState(false);
  const [lines, setLines] = useState<SaleLineItem[]>([{ ...emptyLine }]);
  const [payments, setPayments] = useState<SalePaymentLine[]>([emptyPayment("0.00")]);
  // Protege contra doble clic en "Registrar venta": la misma clave manda la
  // misma venta dos veces, SaleService.create devuelve la que ya existe en
  // vez de crear una segunda. Se regenera tras cada venta exitosa.
  const { idempotencyKey, renewIdempotencyKey } = useIdempotencyKey();

  const updateLine = (index: number, patch: Partial<SaleLineItem>) => {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const handleItemChange = (index: number, item: InventoryItem | null) => {
    updateLine(index, { inventoryItemId: item?.id ?? "", unitPrice: item ? String(item.salePrice) : "" });
  };

  const addLine = () => setLines((prev) => [...prev, { ...emptyLine }]);
  const removeLine = (index: number) => setLines((prev) => prev.filter((_, i) => i !== index));

  const subtotalCents = lines.reduce((sum, line) => sum + lineCents(line.unitPrice, line.quantity), 0);
  const taxCents = percentCents(subtotalCents, applyTax ? taxRatePercent : 0);
  const totalCents = subtotalCents + taxCents;
  const totalAmount = centsToAmount(totalCents);

  const updatePayment = (index: number, patch: Partial<SalePaymentLine>) => {
    setPayments((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };
  const addPayment = () => setPayments((prev) => [...prev, emptyPayment("0.00")]);
  const removePayment = (index: number) => setPayments((prev) => prev.filter((_, i) => i !== index));

  const paymentsCents = sumCents(payments.map((p) => p.amount));
  const paymentsMatchTotal = paymentsCents === totalCents;
  // Credito exige cliente registrado -- no se puede fiar a un cliente
  // anonimo de mostrador (ver SaleService.create, sexta precondicion).
  const hasCreditoWithoutCustomer = payments.some((p) => p.method === "credito") && !customerId;
  const hasCreditoWithoutDueDate = payments.some((p) => p.method === "credito" && !p.dueDate);

  // Con un solo método (el caso común), el monto sigue al total automático
  // -- el cajero solo tiene que pensar en el split cuando de verdad divide
  // el pago entre métodos.
  useEffect(() => {
    if (payments.length === 1) {
      setPayments([{ ...payments[0], amount: totalAmount }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalAmount, payments.length]);

  // Sin conexion no hay forma de validar tarjeta en terminal ni el limite de
  // credito del cliente contra el server -- se fuerza efectivo, no queda
  // como opcion mal elegida (ver plan Fase 5, Rama Venta sin internet).
  useEffect(() => {
    if (!isOnline) {
      setPayments((prev) => prev.map((p) => ({ ...p, method: "efectivo" as const })));
    }
  }, [isOnline]);

  const validLines = lines.filter((l) => l.inventoryItemId && Number(l.quantity) > 0);

  const reset = () => {
    setApplyTax(false);
    setLines([{ ...emptyLine }]);
    setPayments([emptyPayment("0.00")]);
    renewIdempotencyKey();
  };

  return {
    lines,
    payments,
    idempotencyKey,
    applyTax,
    setApplyTax,
    subtotal: Number(centsToAmount(subtotalCents)),
    taxAmount: Number(centsToAmount(taxCents)),
    total: Number(totalAmount),
    paymentsSum: Number(centsToAmount(paymentsCents)),
    paymentsMatchTotal,
    hasCreditoWithoutCustomer,
    hasCreditoWithoutDueDate,
    validLines,
    updateLine,
    handleItemChange,
    addLine,
    removeLine,
    updatePayment,
    addPayment,
    removePayment,
    reset,
  };
};
