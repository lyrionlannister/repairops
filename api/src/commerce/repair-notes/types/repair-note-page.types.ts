import type { StatusStats } from "../../../core/common/types/status-stats.types.js";

export interface RepairNoteFilters {
  branchId: string | null;
  customerId?: string;
  assignedEmployeeId?: string;
  status?: string;
  search?: string;
}

export interface RepairNoteStats extends StatusStats {
  open: number;
}
