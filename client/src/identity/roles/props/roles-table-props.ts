import type { TenantRole } from "../types/roles";

export interface RolesTableProps {
  loading: boolean;
  error: string | null;
  roles: TenantRole[];
  canManage: boolean;
  deletingId: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onView: (role: TenantRole) => void;
  onEdit: (role: TenantRole) => void;
  onDelete: (role: TenantRole) => void;
}
