import type { FC, FormEvent } from "react";
import { Lock } from "lucide-react";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Label } from "@ui/inputs/label";
import { CheckboxField } from "@ui/checkbox/checkbox-field";
import { formatCardNumber, sanitizeDigits } from "../utils/wompi-tokenize";
import type { WompiCardFormProps } from "../props/wompi-card-form-props";

export const WompiCardForm: FC<WompiCardFormProps> = ({
  card,
  acceptance,
  acceptedTerms,
  acceptedPersonalData,
  saving,
  canCancel,
  onChange,
  onAcceptTerms,
  onAcceptPersonalData,
  onSubmit,
  onCancel,
}) => {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3"
    >
      <div>
        <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">Registrar tarjeta</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Con Mastercard renovamos tu plan automáticamente. Con otras tarjetas te avisaremos por
          correo para pagar cada periodo.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <Label htmlFor="card-number">Número de tarjeta</Label>
          <Input
            id="card-number"
            value={card.number}
            onChange={(e) => onChange("number", formatCardNumber(e.target.value))}
            autoComplete="cc-number"
            inputMode="numeric"
            placeholder="0000 0000 0000 0000"
            required
          />
        </div>
        <div className="lg:col-span-2">
          <Label htmlFor="card-holder">Nombre en la tarjeta</Label>
          <Input
            id="card-holder"
            value={card.cardHolder}
            onChange={(e) => onChange("cardHolder", e.target.value)}
            autoComplete="cc-name"
            maxLength={60}
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="card-exp-month">Mes</Label>
            <Input
              id="card-exp-month"
              value={card.expMonth}
              onChange={(e) => onChange("expMonth", sanitizeDigits(e.target.value, 2))}
              autoComplete="cc-exp-month"
              inputMode="numeric"
              placeholder="MM"
              required
            />
          </div>
          <div>
            <Label htmlFor="card-exp-year">Año</Label>
            <Input
              id="card-exp-year"
              value={card.expYear}
              onChange={(e) => onChange("expYear", sanitizeDigits(e.target.value, 2))}
              autoComplete="cc-exp-year"
              inputMode="numeric"
              placeholder="AA"
              required
            />
          </div>
        </div>
        <div>
          <Label htmlFor="card-cvc">CVC</Label>
          <Input
            id="card-cvc"
            type="password"
            value={card.cvc}
            onChange={(e) => onChange("cvc", sanitizeDigits(e.target.value, 4))}
            autoComplete="cc-csc"
            inputMode="numeric"
            placeholder="123"
            required
          />
        </div>
      </div>

      {acceptance ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <CheckboxField
              checked={acceptedTerms}
              onChange={onAcceptTerms}
              label="Acepto los términos y condiciones de Wompi"
            />
            <a
              href={acceptance.acceptancePermalink}
              target="_blank"
              rel="noreferrer"
              className="ml-6 inline-flex min-h-11 items-center self-start text-xs text-brand-500 hover:underline"
            >
              Leer términos
            </a>
          </div>
          <div className="flex flex-col gap-1">
            <CheckboxField
              checked={acceptedPersonalData}
              onChange={onAcceptPersonalData}
              label="Autorizo el tratamiento de mis datos personales"
            />
            <a
              href={acceptance.personalDataAuthPermalink}
              target="_blank"
              rel="noreferrer"
              className="ml-6 inline-flex min-h-11 items-center self-start text-xs text-brand-500 hover:underline"
            >
              Leer autorización
            </a>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-400">Conectando con Wompi...</p>
      )}

      <p className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        <Lock className="size-3.5 shrink-0" />
        Los datos de la tarjeta se envían cifrados directo a Wompi. RepairOps no los guarda.
      </p>

      <div className="flex flex-col gap-3 md:flex-row md:justify-end">
        {canCancel && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full md:min-h-11 md:w-auto"
            onClick={onCancel}
          >
            Cancelar
          </Button>
        )}
        <Button
          type="submit"
          className="min-h-11 w-full md:min-h-11 md:w-auto"
          disabled={saving || !acceptance || !acceptedTerms || !acceptedPersonalData}
        >
          {saving ? "Registrando..." : "Registrar tarjeta"}
        </Button>
      </div>
    </form>
  );
};
