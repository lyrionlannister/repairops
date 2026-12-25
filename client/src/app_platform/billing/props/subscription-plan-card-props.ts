import type { PlanSummary } from "../types/plan";

export interface SubscriptionPlanCardProps {
  summary: PlanSummary;
  portalLoading: boolean;
  canManage: boolean;
  onOpenStripePortal: () => void;
}
