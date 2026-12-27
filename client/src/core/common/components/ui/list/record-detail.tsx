import type { FC } from "react";
import type { RecordDetailProps } from "../../../props/record-view-props";
import { RecordActionButton } from "./record-action-button";

export const RecordDetail: FC<RecordDetailProps> = ({ record, titleId, onAction }) => {
  const primary = record.actions.filter((action) => action.tone === "primary");
  const secondary = record.actions.filter((action) => action.tone !== "primary");

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h2
            id={titleId}
            className="min-w-0 text-lg font-semibold break-words text-gray-800 dark:text-white/90"
          >
            {record.title}
          </h2>
          {record.badge && (
            <span
              className={`mt-1 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${record.badge.className}`}
            >
              {record.badge.label}
            </span>
          )}
        </div>
        {record.subtitle && (
          <p className="text-sm text-gray-500 dark:text-gray-400">{record.subtitle}</p>
        )}
      </div>

      <dl className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
        {record.details.map(({ label, value }) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="shrink-0 text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words text-gray-800 dark:text-white/90">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {record.actions.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {primary.map((action) => (
            <RecordActionButton
              key={action.key}
              action={action}
              onAction={onAction}
              className="col-span-2"
            />
          ))}
          {secondary.map((action, index) => (
            <RecordActionButton
              key={action.key}
              action={action}
              onAction={onAction}
              className={
                secondary.length % 2 === 1 && index === secondary.length - 1 ? "col-span-2" : ""
              }
            />
          ))}
        </div>
      )}
    </div>
  );
};
