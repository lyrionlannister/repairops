import type { FC } from "react";
import { Skeleton } from "@ui/skeleton/skeleton";
import { RepairNoteDetailFrame, RepairNoteDetailRow } from "./repair-note-detail-frame";

const ROW_WIDTHS = ["w-40", "w-52", "w-24", "w-28", "w-28", "w-32"];

export const RepairNoteDetailSkeleton: FC = () => (
  <RepairNoteDetailFrame
    rows={
      <>
        {ROW_WIDTHS.map((width, index) => (
          <RepairNoteDetailRow key={index} label={<Skeleton className="h-5 w-24" />}>
            <Skeleton className={`h-5 ${width}`} />
          </RepairNoteDetailRow>
        ))}
        <RepairNoteDetailRow label={<Skeleton className="h-5 w-16" />} last>
          <Skeleton className="h-5 w-24" />
        </RepairNoteDetailRow>
      </>
    }
    service={
      <>
        <div className="space-y-2">
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
        <div className="space-y-3.5">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-40" />
        </div>
      </>
    }
    actions={<Skeleton className="h-11 w-32 rounded-lg" />}
  />
);
