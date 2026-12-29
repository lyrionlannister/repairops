import type { TenantPlan } from "../types/platform-tenants";

export interface TenantsTableProps {
  tenants: TenantPlan[];
  onView: (tenantId: string) => void;
}
