import { useEffect } from "react";
import { useNavigate } from "react-router";
import { usePlatformTenants } from "./use-platform-tenants";

export const useTenantSubscriptionPage = (tenantId: string | undefined) => {
  const navigate = useNavigate();
  const { tenants, loading, error, fetchAll } = usePlatformTenants();

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return {
    tenant: tenants.find((t) => t.tenantId === tenantId) ?? null,
    loading,
    error,
    back: () => navigate("/platform/tenants"),
  };
};
