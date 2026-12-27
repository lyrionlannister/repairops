import type { FC } from "react";
import { Plus } from "lucide-react";

import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { DatePicker } from "@ui/date-picker/date-picker";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import { InventoryItemSelect } from "@commerce/inventory/components/inventory-item-select";
import { CustomerSelect } from "@common/components/customer-select";
import { METHOD_LABELS, formatMoney } from "../utils/format";
import type { LayawayMethod } from "../types/layaways";
import type { LayawayFormProps } from "../props/layaway-form-props";

const FORM_CARD_CLASS =
  "space-y-4 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3";
export const LayawayForm: FC<LayawayFormProps> = ({
  hasContext,
  customerId,
  onCustomerIdChange,
  expiresAt,
  onExpiresAtChange,
  branchId,
  lines,
  onUpdateLine,
  onItemChange,
  onAddLine,
  depositAmount,
  onDepositAmountChange,
  depositMethod,
  onDepositMethodChange,
  totalValue,
  saving,
  hasCashSession,
  onSubmit,
  onCancel,
}) => (
  <form
    onSubmit={onSubmit}
    className={hasContext ? `${FORM_CARD_CLASS} lg:col-span-2` : FORM_CARD_CLASS}
  >
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field>
        <Label className="text-gray-500">Cliente</Label>
        <CustomerSelect
          value={customerId}
          onChange={(id) => onCustomerIdChange(id)}
          placeholder="Busca un cliente por nombre o teléfono"
        />
      </Field>
      <Field>
        <Label className="text-gray-500">Vence el</Label>
        <DatePicker value={expiresAt} onChange={onExpiresAtChange} />
      </Field>
    </div>

    <Field group className="space-y-3">
      <Label className="text-gray-500">Productos</Label>
      {lines.map((line, index) => (
        <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <InventoryItemSelect
              value={line.inventoryItemId}
              onSelect={(item) => onItemChange(index, item)}
              branchId={branchId}
              blockOutOfStock
            />
          </div>
          <div className="w-full sm:w-24">
            <Input
              type="number"
              placeholder="Cant."
              ariaLabel="Cantidad"
              value={line.quantity}
              onChange={(e) => onUpdateLine(index, { quantity: e.target.value })}
            />
          </div>
          <div className="w-full sm:w-32">
            <Input
              type="number"
              placeholder="Precio"
              ariaLabel="Precio unitario"
              value={line.unitPrice}
              onChange={(e) => onUpdateLine(index, { unitPrice: e.target.value })}
            />
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={onAddLine}>
        <Plus className="mr-1.5 size-4" />
        Agregar producto
      </Button>
    </Field>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field>
        <Label className="text-gray-500">Anticipo</Label>
        <Input
          type="number"
          value={depositAmount}
          onChange={(e) => onDepositAmountChange(e.target.value)}
        />
      </Field>
      <Field>
        <Label className="text-gray-500">Método del anticipo</Label>
        <Select
          value={depositMethod}
          onChange={(value) => onDepositMethodChange(value as LayawayMethod)}
          options={Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }))}
        />
      </Field>
    </div>

    <div className="flex items-center justify-between border-t border-gray-100 pt-4 dark:border-gray-800">
      <span className="text-sm text-gray-500 dark:text-gray-400">Valor total</span>
      <span className="text-xl font-semibold text-gray-800 dark:text-white/90">
        {formatMoney(totalValue)}
      </span>
    </div>

    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
        Cancelar
      </Button>
      <Button type="submit" variant="primary" disabled={saving || !hasCashSession}>
        {saving ? "Guardando..." : "Abrir apartado"}
      </Button>
    </div>
  </form>
);
