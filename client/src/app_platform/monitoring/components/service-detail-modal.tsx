import type { FC } from "react";
import { Modal } from "@ui/modal/modal";
import { formatDateTime } from "../utils/format";
import { serviceMeta } from "../utils/labels";
import { StateBadge } from "./state-badge";
import { DetailRow } from "./detail-row";
import type { ServiceDetailModalProps } from "../props/service-detail-modal-props";

export const ServiceDetailModal: FC<ServiceDetailModalProps> = ({ service, onClose }) => {
  const meta = service ? serviceMeta(service.name) : null;

  return (
    <Modal label={meta?.name ?? "Detalle del servicio"} isOpen={service !== null} onClose={onClose} className="max-w-md p-6">
      {service && meta && (
        <div className="flex flex-col gap-5 pr-10">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">{meta.name}</h3>
            {meta.role && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{meta.role}</p>
            )}
          </div>
          <dl className="flex flex-col gap-4">
            <div>
              <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">Estado</dt>
              <dd className="mt-1">
                <StateBadge state={service.status} />
              </dd>
            </div>
            <DetailRow label="Detalle" value={service.detail ?? "—"} />
            <DetailRow
              label="Latencia"
              value={service.latencyMs === null ? "—" : `${service.latencyMs} ms`}
            />
            {service.lastRunAt !== undefined && (
              <DetailRow
                label="Última corrida"
                value={service.lastRunAt ? formatDateTime(service.lastRunAt) : "Aún sin corridas"}
              />
            )}
            <DetailRow label="Último chequeo" value={formatDateTime(service.checkedAt)} />
          </dl>
        </div>
      )}
    </Modal>
  );
};
