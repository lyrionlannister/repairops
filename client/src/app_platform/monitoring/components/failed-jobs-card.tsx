import type { FC } from "react";
import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { Select } from "@ui/select/select";
import { Pagination } from "@ui/table/pagination";
import { ScrollTable } from "@ui/table/scroll-table";
import { useFailedJobs } from "../hooks/use-failed-jobs";
import { formatDateTime } from "../utils/format";
import { queueLabel } from "../utils/labels";
import type { FailedJobsCardProps } from "../props/failed-jobs-card-props";

const TH =
  "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400";
const TD = "px-4 py-3 text-sm text-gray-600 dark:text-gray-300";

export const FailedJobsCard: FC<FailedJobsCardProps> = ({ queues, canRetry }) => {
  const failed = useFailedJobs(queues);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pt-6">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Trabajos fallidos
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {failed.total} {failed.total === 1 ? "trabajo" : "trabajos"}
            {canRetry && " · reintentar lo devuelve a su cola."}
          </p>
        </div>
        {failed.options.length > 0 && (
          <div className="w-full sm:w-64">
            <Select label="Cola" value={failed.queue} onChange={failed.selectQueue} options={failed.options} />
          </div>
        )}
      </div>

      {(failed.error || failed.success) && (
        <div className="px-5 pb-4 sm:px-6">
          {failed.error ? (
            <Alert variant="error" title="No se pudo completar" message={failed.error} />
          ) : (
            <Alert variant="success" title="Trabajo reintentado" message={failed.success ?? ""} />
          )}
        </div>
      )}

      {failed.jobs.length === 0 ? (
        <p className="px-6 pb-8 pt-2 text-center text-sm text-gray-500 dark:text-gray-400">
          {failed.loading ? "Cargando…" : "Sin trabajos fallidos en esta cola."}
        </p>
      ) : (
        <ScrollTable
          header={
            <tr>
              <th className={TH}>Trabajo</th>
              <th className={TH}>Intentos</th>
              <th className={TH}>Error</th>
              <th className={TH}>Falló</th>
              {canRetry && <th className={TH}>Acción</th>}
            </tr>
          }
        >
          <tbody>
            {failed.jobs.map((job) => (
              <tr
                key={job.id}
                className="border-b border-gray-100 last:border-0 dark:border-gray-800/50"
              >
                <td className="px-4 py-3 text-sm">
                  <span className="block font-medium text-gray-800 dark:text-white/90">
                    {job.name}
                  </span>
                  <span className="block truncate text-xs text-gray-400" title={job.payloadPreview}>
                    {job.payloadPreview}
                  </span>
                </td>
                <td className={TD}>{job.attemptsMade}</td>
                <td
                  className={`${TD} truncate text-error-600 dark:text-error-500`}
                  title={job.failedReason ?? ""}
                >
                  {job.failedReason ?? "—"}
                </td>
                <td className={TD}>{job.failedAt ? formatDateTime(job.failedAt) : "—"}</td>
                {canRetry && (
                  <td className="px-4 py-3">
                    <Button variant="outline" size="sm" onClick={() => failed.askRetry(job)}>
                      Reintentar
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </ScrollTable>
      )}

      {failed.totalPages > 1 && (
        <div className="border-t border-gray-100 px-5 py-4 dark:border-gray-800 sm:px-6">
          <Pagination
            currentPage={failed.page}
            totalPages={failed.totalPages}
            onPageChange={failed.setPage}
          />
        </div>
      )}

      <ConfirmModal
        isOpen={failed.pending !== null}
        title="Reintentar trabajo"
        message={
          failed.pending
            ? `${failed.pending.name} volverá a la cola ${queueLabel(failed.queue)} y se procesará de nuevo.`
            : ""
        }
        confirmLabel="Reintentar"
        loading={failed.retrying}
        onConfirm={() => void failed.confirmRetry()}
        onClose={failed.cancelRetry}
      />
    </section>
  );
};
