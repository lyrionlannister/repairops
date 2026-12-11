import { useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { TenantRole } from "../types/roles";

// Roles del tenant para asignarlos a usuarios (GET /auth/roles, permiso
// users.read). La gestión de roles vive en /roles (roles.read/roles.manage);
// esta lista es la que resuelve los publicIds que viajan en cada usuario.
export const useTenantRoles = () => {
  const { apiClient } = useApiClient();
  const [tenantRoles, setTenantRoles] = useState<TenantRole[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient("/auth/roles");
        if (res.ok && !cancelled) setTenantRoles((await res.json()) as TenantRole[]);
      } catch {
        // Sin catálogo no se pueden nombrar los roles; la pantalla sigue usable.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  return { tenantRoles, loading };
};
