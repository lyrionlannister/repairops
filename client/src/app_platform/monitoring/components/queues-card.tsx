import type { FC } from "react";
import { ScrollTable } from "@ui/table/scroll-table";
import { queueLabel } from "../utils/labels";
import { StateBadge } from "./state-badge";
import type { QueuesCardProps } from "../props/queues-card-props";

const TH =
  "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400";
const TD = "px-4 py-3 text-sm text-gray-600 dark:text-gray-300";

export const QueuesCard: FC<QueuesCardProps> = ({ queues }) => (
  <section className="flex h-full flex-col rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
    <h2 className="px-5 pt-5 pb-4 text-lg font-semibold text-gray-800 dark:text-white/90 sm:px-6 sm:pt-6">
      Colas
    </h2>
    {queues === null ? (
      <p role="alert" className="px-6 pb-6 text-sm text-error-600 dark:text-error-500">
        No se pudieron consultar las colas.
      </p>
    ) : (
      <ScrollTable
        header={
          <tr>
            <th className={TH}>Cola</th>
            <th className={TH}>En espera</th>
            <th className={TH}>Procesando</th>
            <th className={TH}>Retrasados</th>
            <th className={TH}>Fallidos</th>
            <th className={TH}>Worker</th>
          </tr>
        }
      >
        <tbody>
          {queues.map((queue) => (
            <tr
              key={queue.name}
              className="border-b border-gray-100 last:border-0 dark:border-gray-800/50"
            >
              <td className="px-4 py-3 text-sm font-medium text-gray-800 dark:text-white/90">
                {queueLabel(queue.name)}
              </td>
              <td className={TD}>{queue.waiting}</td>
              <td className={TD}>{queue.active}</td>
              <td className={TD}>{queue.delayed}</td>
              <td
                className={
                  queue.failed > 0 ? `${TD} font-medium text-error-600 dark:text-error-500` : TD
                }
              >
                {queue.failed}
              </td>
              <td className="px-4 py-3">
                <StateBadge
                  state={queue.workerRunning ? (queue.paused ? "degraded" : "ok") : "down"}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </ScrollTable>
    )}
  </section>
);
