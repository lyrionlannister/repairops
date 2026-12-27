import type { LayawayRecord } from "./layaways";

export interface LayawayRecordActions {
  onComplete: (layaway: LayawayRecord) => void;
  onRequestCancel: (id: string) => void;
}
