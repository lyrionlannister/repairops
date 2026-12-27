import type { FC } from "react";

import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";

import type { PlatformAccountFormProps } from "../props/platform-account-form-props";
import { PLATFORM_ACCOUNT_FIELDS, secretHint } from "../utils/platform-account";

export const PlatformAccountForm: FC<PlatformAccountFormProps> = ({
  account,
  form,
  onFormChange,
  saving,
  error,
  saved,
  onSubmit,
}) => (
  <form
    onSubmit={onSubmit}
    className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3"
  >
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-medium text-gray-500 dark:text-gray-400">Credenciales de Meta</h2>
      {account?.displayPhoneNumber && (
        <span className="text-sm text-gray-600 dark:text-gray-300">+{account.displayPhoneNumber}</span>
      )}
    </div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {PLATFORM_ACCOUNT_FIELDS.map((field) => (
        <Field key={field.key}>
          <Label className="text-gray-500">{field.label}</Label>
          <Input
            type={field.secret ? "password" : "text"}
            value={form[field.key]}
            onChange={(event) => onFormChange({ ...form, [field.key]: event.target.value })}
            hint={field.secret ? secretHint(account, field.key) : undefined}
            required={!field.secret && field.key !== "appId"}
            disabled={saving}
          />
        </Field>
      ))}
    </div>
    <div className="mt-4 space-y-3">
      {error && <Alert variant="error" title="No se pudo guardar" message={error} />}
      {saved && <Alert variant="success" title="Cuenta guardada" message="Las credenciales quedaron cifradas." />}
    </div>
    <div className="mt-4 flex justify-end">
      <Button type="submit" variant="primary" disabled={saving} className="w-full sm:w-auto">
        {saving ? "Validando con Meta..." : "Guardar"}
      </Button>
    </div>
  </form>
);
