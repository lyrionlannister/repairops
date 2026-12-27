export type SalePeriod = "today" | "week" | "month";

export interface SaleFilters {
  branchId: string | null;
  customerId?: string;
  createdByEmployeeId?: string;
  saleNumber?: number;
  search?: string;
  // Inicio del día, semana (lunes) o mes en curso, en la zona horaria del taller.
  since?: { unit: "day" | "week" | "month"; timeZone: string };
}

export interface SaleStats {
  count: number;
  total: string;
}
