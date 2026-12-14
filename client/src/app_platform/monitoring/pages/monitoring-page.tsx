import { Navigate } from "react-router";
import { PageShell } from "@common/components/page-shell/page-shell";
import { Button } from "@ui/button/button";
import { usePermissions } from "@common/hooks/use-permissions";
import { useMonitoring } from "../hooks/use-monitoring";
import type { ServiceState } from "../types/monitoring";

const STATE_LABEL: Record<ServiceState, string> = {
  ok: "Operativo",
  degraded: "Degradado",
  down: "Caído",
};

const STATE_CLASS: Record<ServiceState, string> = {
  ok: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  degraded: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
  down: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
};

const SERVICE_LABEL: Record<string, string> = {
  api: "API",
  database: "Postgres",
  redis: "Redis / colas",
  automation: "Automatizaciones (n8n)",
  "chat-retention": "Retención de chat",
  queues: "Colas",
};

const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${bytes} B`;
};

const formatUptime = (seconds: number): string => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days > 0
    ? `${days} d ${hours} h`
    : hours > 0
      ? `${hours} h ${minutes} min`
      : `${minutes} min`;
};

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] md:p-5">
    <h2 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">{title}</h2>
    {children}
  </section>
);

const Badge: React.FC<{ state: ServiceState }> = ({ state }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE_CLASS[state]}`}>
    {STATE_LABEL[state]}
  </span>
);

// Salud del sistema: SOLO admin de plataforma. Sin platform.monitoring.read
// la ruta redirige y la entrada no aparece en el menú; la API además exige
// el permiso en cada endpoint.
export const MonitoringPage: React.FC = () => {
  const { can } = usePermissions();
  const { system, queues, failedByQueue, loading, error, retryingId, refresh, fetchFailed, retry } =
    useMonitoring();

  if (!can("platform.monitoring.read")) return <Navigate to="/home" replace />;
  const canRetry = can("platform.monitoring.manage");

  return (
    <PageShell
      scrollHeader
      title="Salud del sistema"
      description="Estado del servidor, los servicios y las colas. Solo visible para el admin de plataforma."
      action={
        <Button variant="secondary" onClick={() => void refresh()} disabled={loading}>
          {loading ? "Actualizando..." : "Actualizar"}
        </Button>
      }
    >
      {error && (
        <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-error-500 dark:bg-red-500/10">
          {error}
        </p>
      )}
      {!system ? (
        <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">
          {loading ? "Cargando..." : "Sin datos todavía."}
        </p>
      ) : (
        <div className="flex flex-col gap-4 md:gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-4">
            <Card title="Estado general">
              <Badge state={system.overall} />
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                Último chequeo: {new Date(system.checkedAt).toLocaleTimeString("es-MX")}
              </p>
            </Card>
            <Card title="CPU">
              <p className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                {system.server.cpu.loadPercent}%
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Carga {system.server.cpu.load1.toFixed(2)} / {system.server.cpu.load5.toFixed(2)} /{" "}
                {system.server.cpu.load15.toFixed(2)} · {system.server.cpu.cores} núcleos
              </p>
            </Card>
            <Card title="Memoria">
              <p className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                {system.server.memory.usedPercent}%
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {formatBytes(system.server.memory.usedBytes)} de{" "}
                {formatBytes(system.server.memory.totalBytes)}
              </p>
            </Card>
            <Card title="Disco">
              {system.server.disk ? (
                <>
                  <p className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                    {system.server.disk.usedPercent}%
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Libre {formatBytes(system.server.disk.freeBytes)} de{" "}
                    {formatBytes(system.server.disk.totalBytes)}
                  </p>
                </>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">No disponible</p>
              )}
            </Card>
          </div>

          <Card title="Servicios">
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {system.services.map((service) => (
                <li
                  key={service.name}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="text-sm text-gray-700 dark:text-gray-300">
                    {SERVICE_LABEL[service.name] ?? service.name.replace("worker:", "Worker ")}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                    {service.lastRunAt
                      ? `Última corrida: ${new Date(service.lastRunAt).toLocaleString("es-MX")}`
                      : service.detail}
                    {service.latencyMs !== null && `${service.latencyMs} ms`}
                    <Badge state={service.status} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              API activa hace {formatUptime(system.server.processUptimeSeconds)} · Servidor{" "}
              {formatUptime(system.server.hostUptimeSeconds)} · Node {system.server.nodeVersion} ·
              Versión {system.server.apiVersion}
            </p>
          </Card>

          {queues.map((queue) => {
            const failed = failedByQueue[queue.name];
            return (
              <Card key={queue.name} title={`Cola ${queue.name}`}>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-700 dark:text-gray-300">
                  <span>En espera: {queue.waiting}</span>
                  <span>Activos: {queue.active}</span>
                  <span>Completados: {queue.completed}</span>
                  <span>Fallidos: {queue.failed}</span>
                  <span>Retrasados: {queue.delayed}</span>
                  <span>{queue.paused ? "Pausada" : "En marcha"}</span>
                  <span>{queue.workerRunning ? "Worker activo" : "Worker detenido"}</span>
                </div>
                {queue.failed === 0 ? (
                  <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                    Sin trabajos fallidos.
                  </p>
                ) : failed ? (
                  <>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left text-sm">
                        <thead>
                          <tr className="text-xs text-gray-500 dark:text-gray-400">
                            <th className="py-1 pr-3">Trabajo</th>
                            <th className="py-1 pr-3">Intentos</th>
                            <th className="py-1 pr-3">Error</th>
                            <th className="py-1 pr-3">Falló</th>
                            <th className="py-1" />
                          </tr>
                        </thead>
                        <tbody>
                          {failed.jobs.map((job) => (
                            <tr
                              key={job.id}
                              className="border-t border-gray-100 dark:border-gray-800"
                            >
                              <td className="py-2 pr-3 text-gray-700 dark:text-gray-300">
                                {job.name}
                                <span className="block max-w-[280px] truncate text-xs text-gray-400">
                                  {job.payloadPreview}
                                </span>
                              </td>
                              <td className="py-2 pr-3">{job.attemptsMade}</td>
                              <td className="max-w-[260px] truncate py-2 pr-3 text-error-500">
                                {job.failedReason ?? "—"}
                              </td>
                              <td className="py-2 pr-3 text-xs text-gray-500 dark:text-gray-400">
                                {job.failedAt
                                  ? new Date(job.failedAt).toLocaleString("es-MX")
                                  : "—"}
                              </td>
                              <td className="py-2 text-right">
                                {canRetry && (
                                  <Button
                                    variant="secondary"
                                    disabled={retryingId === job.id}
                                    onClick={() => {
                                      if (
                                        window.confirm(
                                          `¿Reintentar el trabajo ${job.name} de la cola ${queue.name}?`,
                                        )
                                      ) {
                                        void retry(queue.name, job.id);
                                      }
                                    }}
                                  >
                                    {retryingId === job.id ? "Reintentando..." : "Reintentar"}
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {failed.total > failed.pageSize && (
                      <div className="mt-3 flex items-center gap-3 text-sm">
                        <Button
                          variant="secondary"
                          disabled={failed.page <= 1}
                          onClick={() => void fetchFailed(queue.name, failed.page - 1)}
                        >
                          Anterior
                        </Button>
                        <span className="text-gray-500 dark:text-gray-400">
                          Página {failed.page} de {Math.ceil(failed.total / failed.pageSize)}
                        </span>
                        <Button
                          variant="secondary"
                          disabled={failed.page * failed.pageSize >= failed.total}
                          onClick={() => void fetchFailed(queue.name, failed.page + 1)}
                        >
                          Siguiente
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                    Cargando fallidos...
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </PageShell>
  );
};
