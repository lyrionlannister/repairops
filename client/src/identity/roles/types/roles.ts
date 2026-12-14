import type { Permission } from "@common/types/auth/permission";

// Contrato de la API (api/src/identity/authz/services/role.service.ts, RoleDto):
// el identificador que viaja es publicId, no hay id interno en la respuesta.
export type SystemRoleKey = "owner" | "cashier" | "technician" | "employee";

export interface TenantRole {
  publicId: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  systemKey: SystemRoleKey | null;
  permissions: Permission[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

// GET /roles/permissions: catálogo agrupado con etiquetas en español.
// La API es la única fuente; el front no copia la lista de permisos.
export interface PermissionCatalogEntry {
  permission: Permission;
  label: string;
}

export interface PermissionCatalogGroup {
  key: string;
  label: string;
  permissions: PermissionCatalogEntry[];
}

export interface RoleFormData {
  name: string;
  description: string;
  permissions: Permission[];
}

export interface CreateRolePayload {
  name: string;
  description?: string;
  permissions: Permission[];
}

export interface UpdateRolePayload {
  name?: string;
  description?: string | null;
  permissions?: Permission[];
}
