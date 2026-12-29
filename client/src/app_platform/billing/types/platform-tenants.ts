import type { PlanSummary } from "./plan";

export interface TenantPlan extends PlanSummary {
  tenantId: string;
  tenantName: string;
}
