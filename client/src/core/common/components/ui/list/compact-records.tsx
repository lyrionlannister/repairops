import { Fragment, useId } from "react";
import type { FC } from "react";
import { useRecordSelection } from "../../../hooks/use-record-selection";
import type { CompactRecordsProps } from "../../../props/record-view-props";
import { BottomSheet } from "../sheet/bottom-sheet";
import { CompactRecordRow } from "./compact-record-row";
import { RecordDetail } from "./record-detail";

export const CompactRecords: FC<CompactRecordsProps> = ({ records }) => {
  const titleId = useId();
  const { isSplit, selected, select, clear } = useRecordSelection(records);

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <ul className="min-w-0 divide-y divide-gray-100 md:border-r md:border-gray-100 dark:divide-gray-800 dark:border-gray-800">
        {records.map((record, index) => (
          <Fragment key={record.id}>
            {record.group && record.group !== records[index - 1]?.group && (
              <li className="bg-gray-50 px-4 py-1.5 text-xs font-semibold text-gray-600 dark:bg-gray-900 dark:text-gray-300">
                {record.group}
              </li>
            )}
            <li>
              <CompactRecordRow
                record={record}
                selected={isSplit && record.id === selected?.id}
                opensDialog={!isSplit}
                onSelect={select}
              />
            </li>
          </Fragment>
        ))}
      </ul>

      {isSplit && selected && (
        <section aria-label="Detalle" className="min-w-0">
          <div className="sticky top-28 p-4">
            <RecordDetail record={selected} />
          </div>
        </section>
      )}
      {!isSplit && selected && (
        <BottomSheet labelledBy={titleId} onClose={clear}>
          <RecordDetail record={selected} titleId={titleId} onAction={clear} />
        </BottomSheet>
      )}
    </div>
  );
};
