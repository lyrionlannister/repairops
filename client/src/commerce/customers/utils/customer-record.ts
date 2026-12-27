import { Eye, Pencil, Smartphone, Trash2 } from "lucide-react";
import type { RecordAction, RecordView } from "@common/types/record-view";
import type { CustomerRecordActions } from "../types/customer-record-actions";
import type { Customer } from "../types/customers";
import { formatMoney } from "./format";
import { OVERDUE_BADGE_TONE, hasOverdueCredit, hasPendingCredit } from "./overdue";

const badgeFor = (customer: Customer): RecordView["badge"] => {
  if (hasOverdueCredit(customer)) {
    return { label: "Vencido", className: OVERDUE_BADGE_TONE[customer.overdueLevel ?? "none"] };
  }
  if (hasPendingCredit(customer)) {
    return {
      label: "Al corriente",
      className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
    };
  }
  return undefined;
};

export const toCustomerRecord = (
  customer: Customer,
  options: CustomerRecordActions,
): RecordView => {
  const path = `/commerce/customers/${customer.id}`;
  const balance = hasPendingCredit(customer) ? formatMoney(Number(customer.creditBalance)) : undefined;
  const actions: RecordAction[] = [
    { key: "view", label: "Ver cliente", icon: Eye, tone: "primary", onSelect: () => options.onOpen(path) },
    { key: "devices", label: "Historial de equipos", icon: Smartphone, onSelect: () => options.onOpen(`${path}/devices`) },
  ];
  if (options.canEdit) {
    actions.push({ key: "edit", label: "Editar", icon: Pencil, onSelect: () => options.onOpen(`${path}/edit`) });
  }
  if (options.canDelete) {
    actions.push({ key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => options.onRequestDelete(customer.id) });
  }
  return {
    id: customer.id,
    title: customer.name,
    subtitle: customer.phone || customer.email || "Sin teléfono",
    amount: balance,
    badge: badgeFor(customer),
    details: [
      { label: "Teléfono", value: customer.phone || "—" },
      { label: "Correo", value: customer.email || "—" },
      { label: "Límite de crédito", value: Number(customer.creditLimit) > 0 ? formatMoney(customer.creditLimit) : "—" },
      { label: "Saldo", value: balance ?? "—" },
      ...(hasOverdueCredit(customer)
        ? [{ label: "Vencido", value: formatMoney(Number(customer.overdueBalance)) }]
        : []),
    ],
    actions,
  };
};
