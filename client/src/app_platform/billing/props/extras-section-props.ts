import type { useBillingAction } from "../hooks/use-billing-action";

export interface ExtrasSectionProps {
  billing: ReturnType<typeof useBillingAction>;
  canManage: boolean;
}
