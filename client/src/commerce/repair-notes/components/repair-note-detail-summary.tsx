import type { FC } from "react";
import { describeDevices } from "../utils/devices";
import {
  RepairNoteDetailCheck,
  RepairNoteDetailFrame,
  RepairNoteDetailRow,
} from "./repair-note-detail-frame";
import { STATUS_CONFIG } from "../hooks/use-repair-notes";
import { formatCurrency, formatDate } from "../utils/format";
import type { RepairNoteDetailSummaryProps } from "../props/repair-note-detail-summary-props";

export const RepairNoteDetailSummary: FC<RepairNoteDetailSummaryProps> = ({
  note,
  technicianName,
  serviceTypeNames,
  itemLines,
  uncollected,
  actions,
}) => {
  const status = STATUS_CONFIG[note.status];
  const total = Number(note.totalValue);
  const advance = Number(note.advanceValue ?? 0);
  const paidPct = total > 0 ? Math.min(100, (advance / total) * 100) : 0;

  return (
    <RepairNoteDetailFrame
      rows={
        <>
          <RepairNoteDetailRow label="Cliente">
            {note.customerName}
            {note.contactNumber && (
              <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">
                {note.contactNumber}
              </span>
            )}
          </RepairNoteDetailRow>
          <RepairNoteDetailRow label={note.devices.length > 1 ? `Equipos (${note.devices.length})` : "Equipo"}>
            {describeDevices(note.devices)}
          </RepairNoteDetailRow>
          <RepairNoteDetailRow label="Estado">
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${status?.className ?? ""}`}
            >
              {status?.label ?? note.status}
            </span>
          </RepairNoteDetailRow>
          <RepairNoteDetailRow label="Recibido">{formatDate(note.receivedAt?.slice(0, 10))}</RepairNoteDetailRow>
          <RepairNoteDetailRow label="Entrega estimada">
            {formatDate(note.deliveryDate?.slice(0, 10))}
          </RepairNoteDetailRow>
          <RepairNoteDetailRow label="Técnico">{technicianName ?? "Sin asignar"}</RepairNoteDetailRow>
          <RepairNoteDetailRow label="Total" last={uncollected === null}>
            {formatCurrency(total)}
          </RepairNoteDetailRow>
          {uncollected !== null && (
            <RepairNoteDetailRow label="Sin cobro registrado" last>
              <span className="text-warning-600">{formatCurrency(uncollected)}</span>
            </RepairNoteDetailRow>
          )}
        </>
      }
      footer={
        note.requiresAdvance && (
          <div className="space-y-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold text-gray-800 dark:text-white/90">Anticipo</span>
              <span className="text-gray-500 dark:text-gray-400">
                {formatCurrency(advance)} de {formatCurrency(total)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${paidPct}%` }} />
            </div>
          </div>
        )
      }
      service={
        <>
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Servicio</h3>
            <ul className="mt-1 space-y-2">
              {note.devices.map((device, index) => (
                <li key={index} className="text-sm text-gray-500 dark:text-gray-400">
                  {note.devices.length > 1 && (
                    <span className="font-medium text-gray-700 dark:text-gray-300">
                      {device.brand} {device.model}:{" "}
                    </span>
                  )}
                  {device.reportedFailure}
                  {device.deviceOff && (
                    <span className="ml-1 text-xs font-medium text-orange-600 dark:text-orange-400">(apagado)</span>
                  )}
                  {(serviceTypeNames[index] ?? []).length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {serviceTypeNames[index]?.map((name) => (
                        <span
                          key={name}
                          className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"
                        >
                          {name}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <ul className="space-y-3.5">
            {itemLines.map((line) => (
              <RepairNoteDetailCheck key={line.id}>
                {line.quantity} × {line.name} ({formatCurrency(line.quantity * Number(line.unitPrice))})
              </RepairNoteDetailCheck>
            ))}
            <RepairNoteDetailCheck included={note.hasWarranty}>Garantía</RepairNoteDetailCheck>
            <RepairNoteDetailCheck included={note.hasExtendedWarranty}>
              Garantía extendida
              {note.hasExtendedWarranty && note.extendedWarrantyDays
                ? ` (${note.extendedWarrantyDays} días)`
                : ""}
            </RepairNoteDetailCheck>
          </ul>

          {note.technicianNotes && (
            <div className="rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/5">
              <p className="mb-1 font-medium text-gray-500 dark:text-gray-400">Notas del técnico</p>
              <p className="text-gray-700 dark:text-gray-300">{note.technicianNotes}</p>
            </div>
          )}
        </>
      }
      actions={actions}
    />
  );
};
