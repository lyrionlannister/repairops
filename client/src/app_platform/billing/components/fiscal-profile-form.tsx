import type { FC, FormEvent } from "react";
import { Button } from "@ui/button/button";
import { Field } from "@ui/field/field";
import { Input } from "@ui/inputs/input";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import { CO_IDENTIFICATION_OPTIONS, PERSON_TYPE_OPTIONS } from "../utils/fiscal-profile";
import type { FiscalForm } from "../types/fiscal-profile";
import type { FiscalProfileFormProps } from "../props/fiscal-profile-form-props";

export const FiscalProfileForm: FC<FiscalProfileFormProps> = ({
  country,
  form,
  errors,
  saving,
  onChange,
  onSubmit,
}) => {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const input = (field: keyof FiscalForm, label: string, maxLength: number, numeric = false) => (
    <Field>
      <Label>{label}</Label>
      <Input
        value={form[field]}
        onChange={(event) => onChange(field, event.target.value)}
        maxLength={maxLength}
        inputMode={numeric ? "numeric" : undefined}
        autoComplete={field === "email" ? "email" : undefined}
        error={Boolean(errors[field])}
        hint={errors[field]}
      />
    </Field>
  );

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field>
        <Label>Tipo de persona</Label>
        <Select
          value={form.personType}
          onChange={(value) => onChange("personType", value)}
          options={PERSON_TYPE_OPTIONS}
        />
      </Field>
      {input("legalName", "Nombre o razón social", 200)}
      {input("email", "Correo para las facturas", 254)}
      {country === "CO" ? (
        <>
          <Field>
            <Label>Tipo de documento</Label>
            <Select
              value={form.identificationType}
              onChange={(value) => onChange("identificationType", value)}
              placeholder="Elige una opción"
              options={CO_IDENTIFICATION_OPTIONS}
            />
            {errors.identificationType && (
              <p role="alert" className="mt-1.5 text-xs text-error-500">
                {errors.identificationType}
              </p>
            )}
          </Field>
          {input("identification", "Número de documento", 20)}
          {input("municipalityCode", "Código de municipio (DANE, 5 dígitos)", 5, true)}
        </>
      ) : (
        <>
          {input("identification", "RFC", 13)}
          {input("taxRegime", "Régimen fiscal (3 dígitos)", 3, true)}
          {input("postalCode", "Código postal", 5, true)}
        </>
      )}
      <Button type="submit" className="min-h-11 w-full md:w-auto md:self-end" disabled={saving}>
        {saving ? "Guardando..." : "Guardar datos"}
      </Button>
    </form>
  );
};
