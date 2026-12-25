import type { FC } from "react";
import { Settings } from "lucide-react";
import { Button } from "@ui/button/button";
import { Badge } from "@ui/badge/badge";
import { STATUS_BADGE_COLOR, STATUS_LABELS } from "../utils/format";
import { formatDate } from "../utils/subscription";
import type { SubscriptionPlanCardProps } from "../props/subscription-plan-card-props";

export const SubscriptionPlanCard: FC<SubscriptionPlanCardProps> = ({
  summary,
  portalLoading,
  canManage,
  onOpenStripePortal,
}) => (
  <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3 md:flex-row md:items-center md:justify-between">
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold uppercase text-gray-400">Plan actual</p>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-semibold text-gray-800 dark:text-white/90">
          {summary.plan?.name ?? "Sin plan"}
        </p>
        <Badge color={STATUS_BADGE_COLOR[summary.status]}>{STATUS_LABELS[summary.status]}</Badge>
      </div>
      {summary.currentPeriodEnd && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {summary.status === "trialing" ? "La prueba termina el " : "Periodo actual hasta el "}
          {formatDate(summary.currentPeriodEnd)}
        </p>
      )}
    </div>
    {summary.billingProvider === "stripe" && (
      <Button
        variant="outline"
        className="min-h-11 w-full md:w-auto"
        disabled={!canManage || portalLoading}
        onClick={onOpenStripePortal}
      >
        <Settings className="size-4" />
        {portalLoading ? "Abriendo..." : "Gestionar suscripción"}
      </Button>
    )}
  </div>
);
