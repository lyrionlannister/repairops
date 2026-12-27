import type { FC } from "react";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { CustomerSelect } from "@common/components/customer-select";
import { SectionTitle } from "./section-title";
import type { RepairNoteCustomerSectionProps } from "../props/repair-note-customer-section-props";

export const RepairNoteCustomerSection: FC<RepairNoteCustomerSectionProps> = ({
  customerId,
  customerName,
  contactNumber,
  saving,
  onCustomerChange,
  onCustomerNameChange,
  onContactNumberChange,
}) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3 space-y-4">
    <SectionTitle>Datos del cliente</SectionTitle>
    <Field>
      <Label className="text-gray-500">Cliente existente</Label>
      <CustomerSelect value={customerId} onChange={onCustomerChange} disabled={saving} />
    </Field>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field>
        <Label className="text-gray-500">
          Nombre <span className="text-red-500">*</span>
        </Label>
        <Input
          required
          placeholder="Nombre del cliente"
          value={customerName}
          onChange={(e) => onCustomerNameChange(e.target.value)}
          disabled={saving}
        />
      </Field>
      <Field>
        <Label className="text-gray-500">
          Teléfono (opcional)
        </Label>
        <Input
          placeholder="Ej. 833 123 4567"
          value={contactNumber}
          onChange={(e) => onContactNumberChange(e.target.value)}
          disabled={saving}
        />
      </Field>
    </div>
  </div>
);
