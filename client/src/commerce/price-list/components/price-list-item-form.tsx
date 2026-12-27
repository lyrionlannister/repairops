import type { FC } from "react";

import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import type { PriceListItemFormProps } from "../props/price-list-item-form-props";

export const PriceListItemForm: FC<PriceListItemFormProps> = ({
  form,
  loading,
  saving,
  isEdit,
  suppliers,
  hasPanel,
  onChange,
  onSupplierChange,
  onSubmit,
  onCancel,
}) => (
  <form
    onSubmit={onSubmit}
    className={[
      "space-y-4 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3",
      hasPanel ? "lg:col-span-2" : "max-w-lg",
    ].join(" ")}
  >
    <div className="grid grid-cols-2 gap-3">
      <Field>
        <Label className="text-gray-500">Marca</Label>
        <Input
          name="brand"
          placeholder="Samsung"
          value={form.brand}
          onChange={onChange}
          required
          disabled={loading}
        />
      </Field>
      <Field>
        <Label className="text-gray-500">Modelo</Label>
        <Input
          name="model"
          placeholder="A32 5G"
          value={form.model}
          onChange={onChange}
          required
          disabled={loading}
        />
      </Field>
    </div>

    <Field>
      <Label htmlFor="price-item-supplier" className="text-gray-500">Proveedor</Label>
      <select
        id="price-item-supplier"
        name="supplierId"
        value={form.supplierId}
        onChange={(event) => onSupplierChange(event.target.value)}
        required
        disabled={loading}
        className="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
      >
        <option value="" disabled>
          Seleccionar proveedor
        </option>
        {suppliers.map((supplier) => (
          <option key={supplier.id} value={supplier.id}>
            {supplier.name}
          </option>
        ))}
      </select>
    </Field>

    <Field>
      <Label className="text-gray-500">Precio</Label>
      <Input
        name="price"
        type="number"
        placeholder="200"
        value={form.price}
        onChange={onChange}
        required
        disabled={loading}
      />
    </Field>

    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="outline" onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" variant="primary" disabled={saving}>
        {isEdit ? "Guardar cambios" : "Crear producto"}
      </Button>
    </div>
  </form>
);
