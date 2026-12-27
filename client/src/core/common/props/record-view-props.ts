import type { RecordAction, RecordView } from "../types/record-view";

export interface CompactRecordsProps {
  records: RecordView[];
}

export interface CompactRecordRowProps {
  record: RecordView;
  selected: boolean;
  opensDialog: boolean;
  onSelect: (id: string) => void;
}

export interface RecordDetailProps {
  record: RecordView;
  titleId?: string;
  onAction?: () => void;
}

export interface RecordActionButtonProps {
  action: RecordAction;
  className?: string;
  onAction?: () => void;
}
