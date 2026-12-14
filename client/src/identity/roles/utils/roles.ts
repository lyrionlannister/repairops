import type { Permission } from "@common/types/auth/permission";
import type { TenantRole } from "../types/roles";

// El rol Administrador (owner) es inmutable en la API: no se renombra, no se
// le quitan permisos y no se elimina. La UI solo lo muestra en lectura.
export const isOwnerRole = (role: TenantRole): boolean => role.systemKey === "owner";

// Borrar un rol con usuarios asignados lo bloquea la API con 409; aquí se
// deshabilita antes para no ofrecer una acción que va a fallar.
export const canDeleteRole = (role: TenantRole): boolean =>
  !isOwnerRole(role) && role.userCount === 0;

export const togglePermission = (
  permissions: readonly Permission[],
  permission: Permission,
  checked: boolean,
): Permission[] =>
  checked
    ? permissions.includes(permission)
      ? [...permissions]
      : [...permissions, permission]
    : permissions.filter((current) => current !== permission);

export const togglePermissionGroup = (
  permissions: readonly Permission[],
  groupPermissions: readonly Permission[],
  checked: boolean,
): Permission[] => {
  if (!checked) return permissions.filter((current) => !groupPermissions.includes(current));
  return [...new Set([...permissions, ...groupPermissions])];
};
