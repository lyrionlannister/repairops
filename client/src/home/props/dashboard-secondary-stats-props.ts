import type { CreditPortfolio } from "../types/dashboard-page";

export interface DashboardSecondaryStatsProps {
  openRepairNotes: number;
  criticalStockItems: number;
  openCashSessions: number;
  onlineUsers: number;
  credit: CreditPortfolio | null;
  // Reserva la fila de créditos mientras carga cuando el rol ve importes.
  showCredit?: boolean;
  loading?: boolean;
}
