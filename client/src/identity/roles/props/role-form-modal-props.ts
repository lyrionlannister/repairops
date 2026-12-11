import type { PermissionCatalogGroup, RoleFormData, TenantRole } from "../types/roles";

export interface RoleFormModalProps {
  isOpen: boolean;
  // null = crear un rol nuevo; con rol = editar (o ver, si readOnly).
  role: TenantRole | null;
  catalog: PermissionCatalogGroup[];
  readOnly: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (form: RoleFormData) => void;
}
