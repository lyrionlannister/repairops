import type { FC, FormEvent } from "react";
import { Button } from "@ui/button/button";
import { Field } from "@ui/field/field";
import { Input } from "@ui/inputs/input";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import { formatBillingAmount } from "@common/utils/billing-currency";
import { extraTotal, MAX_EXTRAS, parseQuantity } from "../utils/extras";
import type { ExtraKind } from "../types/extra";
import type { ExtrasFormProps } from "../props/extras-form-props";

export const ExtrasForm: FC<ExtrasFormProps> = ({
  options,
  kind,
  quantity,
  busy,
  canManage,
  onKind,
  onQuantity,
  onBuy,
}) => {
  const price = options.find((option) => option.kind === kind)?.price ?? null;
  const currency = options.find((option) => option.kind === kind)?.currency ?? "COP";
  const amount = parseQuantity(quantity);
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onBuy();
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3"
    >
      <div>
        <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">
          Usuarios y sucursales extra
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Amplía el límite de tu plan con un pago único.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field>
          <Label>Tipo de extra</Label>
          <Select
            value={kind}
            onChange={(value) => onKind(value as ExtraKind)}
            options={[
              { value: "user", label: "Usuario" },
              { value: "branch", label: "Sucursal" },
            ]}
          />
        </Field>
        <Field>
          <Label>Cantidad</Label>
          <Input
            value={quantity}
            onChange={(event) => onQuantity(event.target.value)}
            inputMode="numeric"
            maxLength={4}
            error={amount === null}
            hint={amount === null ? `Escribe un número de 1 a ${MAX_EXTRAS}` : undefined}
          />
        </Field>
      </div>
      <dl aria-live="polite" className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">Precio unitario</dt>
          <dd className="font-medium text-gray-800 dark:text-white/90">
            {price ? formatBillingAmount(price, currency) : "Precio no disponible"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">Total</dt>
          <dd className="font-medium text-gray-800 dark:text-white/90">
            {price && amount !== null
              ? formatBillingAmount(extraTotal(price, amount), currency)
              : "—"}
          </dd>
        </div>
      </dl>
      <Button
        type="submit"
        className="min-h-11 w-full md:w-auto md:self-end"
        disabled={!canManage || busy || price === null || amount === null}
      >
        {busy ? "Procesando..." : "Comprar extras"}
      </Button>
    </form>
  );
};
