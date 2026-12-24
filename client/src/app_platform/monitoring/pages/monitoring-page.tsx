import { Navigate } from "react-router";
import { PageShell } from "@common/components/page-shell/page-shell";
import { Alert } from "@ui/alert/alert";
import { Skeleton } from "@ui/skeleton/skeleton";
import { usePermissions } from "@common/hooks/use-permissions";
import { useMonitoringLive } from "../hooks/use-monitoring-live";
import { LiveIndicator } from "../components/live-indicator";
import { ServerMetricsCards } from "../components/server-metrics-cards";
import { UsageChartCard } from "../components/usage-chart-card";
import { ServicesStatusCard } from "../components/services-status-card";
import { QueuesCard } from "../components/queues-card";
import { FailedJobsCard } from "../components/failed-jobs-card";

// Salud del sistema: SOLO admin de plataforma. Sin platform.monitoring.read
// la ruta redirige y la entrada no aparece en el menú; la API además exige
// el permiso en cada endpoint y en el socket.
export const MonitoringPage: React.FC = () => {
  const { can } = usePermissions();
  const { report, history, liveStatus, error } = useMonitoringLive();

  if (!can("platform.monitoring.read")) return <Navigate to="/home" replace />;

  return (
    <PageShell
      scrollHeader
      title="Salud del sistema"
      description="Servidor, servicios y colas. Solo visible para el admin de plataforma."
      action={<LiveIndicator status={liveStatus} checkedAt={report?.checkedAt ?? null} />}
    >
      <div className="flex flex-col gap-4 md:gap-6">
        {error && !report && (
          <Alert variant="error" title="No se pudo cargar el estado" message={error} />
        )}

        {!report && !error && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-40 rounded-2xl" />
            ))}
          </div>
        )}

        {report && (
          <>
            <ServerMetricsCards server={report.server} />
            <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-12">
              <div className="min-w-0 xl:col-span-7">
                <UsageChartCard history={history} />
              </div>
              <div className="min-w-0 xl:col-span-5">
                <ServicesStatusCard services={report.services} server={report.server} />
              </div>
            </div>
            <QueuesCard queues={report.queues} />
            <FailedJobsCard queues={report.queues} canRetry={can("platform.monitoring.manage")} />
          </>
        )}
      </div>
    </PageShell>
  );
};
