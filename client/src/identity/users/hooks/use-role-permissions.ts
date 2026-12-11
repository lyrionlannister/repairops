import { useMemo } from "react";
import { useTenantRoles } from "@identity/roles/hooks/use-tenant-roles";
import { grantedPermissions, summarizePermissions } from "../utils/role-permissions";

// Resumen de permisos de los roles elegidos, desde el catálogo dinámico del
// tenant (GET /auth/roles): cada rol trae sus permisos, incluidos los propios.
export const useRolePermissions = (roleIds: readonly string[]) => {
  const { tenantRoles, loading } = useTenantRoles();

  const summary = useMemo(
    () => summarizePermissions(grantedPermissions(roleIds, tenantRoles)),
    [roleIds, tenantRoles],
  );

  return { summary, loading, tenantRoles };
};
