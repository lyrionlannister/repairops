import type { FC } from "react";
import type { RecordActionButtonProps } from "../../../props/record-view-props";

const TONES = {
  primary: "border-brand-600 bg-brand-600 text-white hover:bg-brand-700",
  danger:
    "border-gray-300 bg-white text-error-600 hover:bg-error-50 dark:border-gray-700 dark:bg-gray-900 dark:text-error-400 dark:hover:bg-error-500/10",
  default:
    "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-white/5",
};

export const RecordActionButton: FC<RecordActionButtonProps> = ({
  action,
  className = "",
  onAction,
}) => {
  const Icon = action.icon;
  return (
    <button
      type="button"
      disabled={action.disabled}
      onClick={() => {
        onAction?.();
        action.onSelect();
      }}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${TONES[action.tone ?? "default"]} ${className}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {action.label}
    </button>
  );
};
