import type { TenantRole } from "@identity/roles/types/roles";
import type { UserRecord } from "./users";

export interface UserRecordActions {
  tenantRoles: readonly TenantRole[];
  togglingId: string | null;
  onEdit: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onResetMfa: (user: UserRecord) => void;
}
