import type { FiscalCountry, FiscalErrors, FiscalForm } from "../types/fiscal-profile";

export interface FiscalProfileFormProps {
  country: FiscalCountry;
  form: FiscalForm;
  errors: FiscalErrors;
  saving: boolean;
  onChange: (field: keyof FiscalForm, value: string) => void;
  onSubmit: () => void;
}
