import { useCallback, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { TenantPlan } from "../types/platform-tenants";
import { readApiError } from "@common/utils/api-error";

/** Solo admin de plataforma (`platform.tenants.read`). Es de lectura. */
export const usePlatformTenants = () => {
  const { apiClient } = useApiClient();
  const [tenants, setTenants] = useState<TenantPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient("/platform/tenants");
      if (!response.ok) throw new Error(await readApiError(response, "Error al cargar talleres"));
      setTenants(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  return { tenants, loading, error, fetchAll };
};
