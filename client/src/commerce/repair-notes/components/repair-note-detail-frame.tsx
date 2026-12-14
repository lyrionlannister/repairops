import type { FC } from "react";
import { Check, X } from "lucide-react";
import type {
  RepairNoteDetailCheckProps,
  RepairNoteDetailFrameProps,
  RepairNoteDetailRowProps,
} from "../props/repair-note-detail-frame-props";

export const RepairNoteDetailRow: FC<RepairNoteDetailRowProps> = ({ label, last = false, children }) => (
  <div
    className={`space-y-1 py-4 ${last ? "" : "border-b border-gray-200 first:pt-0 dark:border-gray-800"}`}
  >
    <div className="text-sm text-gray-500 dark:text-gray-400">{label}</div>
    <div className="text-sm font-semibold text-gray-800 dark:text-white/90">{children}</div>
  </div>
);

export const RepairNoteDetailCheck: FC<RepairNoteDetailCheckProps> = ({ included = true, children }) => (
  <li className="flex items-start gap-3 text-sm">
    {included ? (
      <Check className="mt-0.5 size-4 shrink-0 text-gray-800 dark:text-white/90" />
    ) : (
      <X className="mt-0.5 size-4 shrink-0 text-gray-400" />
    )}
    <span
      className={
        included
          ? "font-medium text-gray-600 dark:text-gray-300"
          : "font-medium text-gray-400 line-through"
      }
    >
      {children}
    </span>
  </li>
);

export const RepairNoteDetailFrame: FC<RepairNoteDetailFrameProps> = ({
  rows,
  footer,
  service,
  actions,
}) => (
  <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
    <div className="border-b border-gray-200 px-6 py-5 dark:border-gray-800">
      <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Detalles de la nota</h2>
    </div>

    <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-2">
      <div className="self-start rounded-2xl border border-gray-200 dark:border-gray-800">
        <div className="px-5 pt-5">{rows}</div>
        {footer}
      </div>

      <div className="flex flex-col gap-6">
        <div className="space-y-5">{service}</div>
        <div className="mt-auto flex flex-wrap justify-end gap-3 pt-2">{actions}</div>
      </div>
    </div>
  </div>
);
