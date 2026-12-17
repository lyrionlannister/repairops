import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { apiErrorText, readApiError } from "@common/utils/api-error";
import type {
  WhatsappPlatformAccount,
  WhatsappPlatformAccountForm,
} from "../types/whatsapp-platform-account";
import { formFromAccount, payloadFromForm } from "../utils/platform-account";

export const useWhatsappPlatformAccount = () => {
  const { apiClient } = useApiClient();
  const [account, setAccount] = useState<WhatsappPlatformAccount | null>(null);
  const [form, setForm] = useState<WhatsappPlatformAccountForm>(formFromAccount(null));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient("/platform/whatsapp-account");
      if (!res.ok) throw new Error(await readApiError(res, "No se pudo cargar la cuenta de WhatsApp"));
      const body = (await res.json()) as WhatsappPlatformAccount | null;
      setAccount(body);
      setForm(formFromAccount(body));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await apiClient("/platform/whatsapp-account", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadFromForm(form)),
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => ({}));
        throw new Error(apiErrorText(body, "No se pudo guardar la cuenta de WhatsApp"));
      }
      const body = (await res.json()) as WhatsappPlatformAccount;
      setAccount(body);
      setForm(formFromAccount(body));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  return { account, form, setForm, loading, saving, error, saved, save };
};
