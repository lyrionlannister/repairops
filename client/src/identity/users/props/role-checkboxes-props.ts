import type { TenantRole } from "@identity/roles/types/roles";

export interface RoleCheckboxesProps {
  roles: string[];
  availableRoles: TenantRole[];
  loading: boolean;
  disabled: boolean;
  onChange: (roles: string[]) => void;
}
