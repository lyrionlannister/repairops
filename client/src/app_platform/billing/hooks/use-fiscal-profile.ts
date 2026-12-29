import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { readApiError } from "@common/utils/api-error";
import type { FiscalCountry, FiscalErrors, FiscalForm } from "../types/fiscal-profile";
import { emptyFiscalForm, fiscalPayload, validateFiscalForm } from "../utils/fiscal-profile";

/**
 * Datos de facturación del taller. Se consultan al abrir; sin perfil el formulario va vacío.
 */
export const useFiscalProfile = (isOpen: boolean, country: FiscalCountry, onSaved: () => void) => {
  const { apiClient } = useApiClient();
  const [form, setForm] = useState<FiscalForm>(emptyFiscalForm);
  const [errors, setErrors] = useState<FiscalErrors>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setErrors({});
    setError(null);
    void (async () => {
      const response = await apiClient("/billing/fiscal-profile").catch(() => null);
      if (!active) return;
      if (response?.ok) {
        const profile = (await response.json()) as Partial<Record<keyof FiscalForm, string | null>>;
        const saved = Object.fromEntries(
          Object.keys(emptyFiscalForm).map((field) => [
            field,
            profile[field as keyof FiscalForm] ?? emptyFiscalForm[field as keyof FiscalForm],
          ]),
        ) as unknown as FiscalForm;
        setForm(saved);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [apiClient, isOpen]);

  const change = useCallback((field: keyof FiscalForm, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }, []);

  const save = useCallback(async () => {
    const found = validateFiscalForm(country, form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    setError(null);
    try {
      const response = await apiClient("/billing/fiscal-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fiscalPayload(country, form)),
      });
      if (response.ok) onSaved();
      else setError(await readApiError(response, "No se pudieron guardar los datos"));
    } catch {
      setError("No se pudo contactar al servidor.");
    } finally {
      setSaving(false);
    }
  }, [apiClient, country, form, onSaved]);

  return { form, errors, loading, saving, error, change, save };
};
