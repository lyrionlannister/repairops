import type { FilterChipOption } from "@common/types/filter-chips";
import type { Branch } from "@identity/branches/types/branches";
import type { CountTab, LineDraft, OpenCountLookupStatus } from "../types/inventory-count-page";
import type { InventoryCountItemRecord } from "../types/inventory-counts";

export interface OpenCountFormProps {
  branches: Branch[];
  branchId: string;
  saving: boolean;
  onBranchChange: (id: string) => void;
  lookupStatus: OpenCountLookupStatus;
  openCountNumber?: number;
  onStart: () => void;
}

export interface CountToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  tab: CountTab;
  tabOptions: Array<FilterChipOption<CountTab>>;
  onTabChange: (tab: CountTab) => void;
  isOpen: boolean;
  progress: { counted: number; total: number; percent: number };
}

export interface CountLineProps {
  line: InventoryCountItemRecord;
  draft: LineDraft;
  isOpen: boolean;
  needsReason: boolean;
  saving: boolean;
  onDraftChange: (patch: Partial<LineDraft>) => void;
  onSave: () => void;
}
