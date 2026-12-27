import type { FC } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@ui/button/button";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import type { OpenCountFormProps } from "../props/inventory-count-props";
import { startCountLabel } from "../utils/count-lines";

export const OpenCountForm: FC<OpenCountFormProps> = ({
  branches,
  branchId,
  saving,
  lookupStatus,
  openCountNumber,
  onBranchChange,
  onStart,
}) => (
  <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field className="w-full sm:w-60">
        <Label className="text-gray-500">Sucursal</Label>
        <Select
          value={branchId}
          onChange={onBranchChange}
          label="Sucursal"
          placeholder="Selecciona una sucursal"
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
        />
      </Field>
      <Button
        variant="primary"
        onClick={onStart}
        disabled={saving || !branchId || lookupStatus === "checking"}
        className="min-h-11"
      >
        <ClipboardCheck className="size-4" aria-hidden />
        {startCountLabel(lookupStatus, openCountNumber)}
      </Button>
    </div>
    <p role="status" className="text-sm text-gray-600 empty:hidden dark:text-gray-300">
      {lookupStatus === "failed" && "No pudimos revisar si hay un conteo abierto."}
      {openCountNumber !== undefined &&
        "Esta sucursal tiene un conteo sin cerrar. Lo que ya guardaste se conserva."}
    </p>
  </div>
);
