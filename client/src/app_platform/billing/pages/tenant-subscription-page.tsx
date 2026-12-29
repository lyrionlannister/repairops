import { useParams } from "react-router";

import { PageShell } from "@common/components/page-shell/page-shell";
import { Button } from "@ui/button/button";

import { useTenantSubscriptionPage } from "../hooks/use-tenant-subscription-page";
import { PlanUsageCard } from "../components/plan-usage-card";
import { SubscriptionPlanCard } from "../components/subscription-plan-card";

export const TenantSubscriptionPage: React.FC = () => {
  const { tenantId } = useParams<{ tenantId: string }>();
  const page = useTenantSubscriptionPage(tenantId);

  return (
    <PageShell
      title="Plan del taller"
      description={page.tenant?.tenantName ?? "Plan, extras y estado."}
    >
      <div className="flex max-w-2xl flex-col gap-4">
        {page.tenant ? (
          <>
            <SubscriptionPlanCard summary={page.tenant} />
            <PlanUsageCard summary={page.tenant} />
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Extras comprados: {page.tenant.extraUsers} usuarios y {page.tenant.extraBranches}{" "}
              sucursales.
            </p>
          </>
        ) : (
          <p role="status" className="text-sm text-gray-500 dark:text-gray-400">
            {page.loading ? "Cargando..." : (page.error ?? "No se encontró el taller.")}
          </p>
        )}
        <Button
          variant="outline"
          className="min-h-11 w-full md:w-auto md:self-start"
          onClick={page.back}
        >
          Volver a talleres
        </Button>
      </div>
    </PageShell>
  );
};
