import type { FC } from "react";
import type { CompactRecordRowProps } from "../../../props/record-view-props";

export const CompactRecordRow: FC<CompactRecordRowProps> = ({
  record,
  selected,
  opensDialog,
  onSelect,
}) => (
  <button
    type="button"
    aria-haspopup={opensDialog ? "dialog" : undefined}
    aria-current={selected || undefined}
    onClick={() => onSelect(record.id)}
    className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${
      selected
        ? "bg-brand-50 dark:bg-brand-500/15"
        : "hover:bg-gray-50 active:bg-gray-100 dark:hover:bg-white/3 dark:active:bg-white/5"
    }`}
  >
    {record.figure && (
      <span className="w-11 shrink-0 text-center">
        <span
          className={`block text-lg leading-tight font-semibold tabular-nums ${
            record.figure.alert
              ? "text-error-600 dark:text-error-400"
              : "text-gray-800 dark:text-white/90"
          }`}
        >
          {record.figure.value}
        </span>
        <span className="block text-[11px] text-gray-500 dark:text-gray-400">
          {record.figure.label}
        </span>
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
        {record.title}
      </span>
      {record.subtitle && (
        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
          {record.subtitle}
        </span>
      )}
    </span>
    <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1">
      {record.amount && (
        <span className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">
          {record.amount}
        </span>
      )}
      {record.badge && (
        <span
          className={`max-w-full truncate rounded-full px-2 py-0.5 text-xs font-medium ${record.badge.className}`}
        >
          {record.badge.label}
        </span>
      )}
    </span>
  </button>
);
