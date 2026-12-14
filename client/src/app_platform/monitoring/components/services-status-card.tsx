import { useState } from "react";
import type { FC } from "react";
import { formatDateTime, formatUptime } from "../utils/format";
import { STATE_BADGE_CLASS, STATE_DOT_CLASS, serviceMeta } from "../utils/labels";
import { StateBadge } from "./state-badge";
import { ServiceDetailModal } from "./service-detail-modal";
import type { ServiceStatus } from "../types/monitoring";
import type { ServicesStatusCardProps } from "../props/services-status-card-props";

export const ServicesStatusCard: FC<ServicesStatusCardProps> = ({ services, server }) => {
  const [selected, setSelected] = useState<ServiceStatus | null>(null);
  const down = services.filter((service) => service.status === "down").length;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Servicios</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_BADGE_CLASS[down > 0 ? "down" : "ok"]}`}
        >
          {down > 0 ? `${down} caído${down === 1 ? "" : "s"}` : "Todos activos"}
        </span>
      </div>

      {/* Tope de altura para que una lista larga no deforme la gráfica de al lado. */}
      <ul className="custom-scrollbar max-h-88 flex-1 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
        {services.map((service) => {
          const meta = serviceMeta(service.name);
          const detail = service.lastRunAt
            ? `Última corrida: ${formatDateTime(service.lastRunAt)}`
            : (service.detail ?? meta.role);
          return (
            <li key={service.name}>
              <button
                type="button"
                onClick={() => setSelected(service)}
                className="flex min-h-11 w-full items-start justify-between gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
              >
                <span className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${STATE_DOT_CLASS[service.status]}`}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-800 dark:text-white/90">
                      {meta.name}
                    </span>
                    <span
                      className="block truncate text-xs text-gray-500 dark:text-gray-400"
                      title={detail}
                    >
                      {detail}
                      {service.latencyMs !== null && ` · ${service.latencyMs} ms`}
                    </span>
                  </span>
                </span>
                <StateBadge state={service.status} />
              </button>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
        API activa hace {formatUptime(server.processUptimeSeconds)} · Node {server.nodeVersion} ·
        Versión {server.apiVersion}
      </p>

      <ServiceDetailModal service={selected} onClose={() => setSelected(null)} />
    </section>
  );
};
