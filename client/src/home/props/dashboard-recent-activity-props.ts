import type { ActivityItem } from "../types/dashboard-page";

export interface DashboardRecentActivityProps {
  recentActivity: ActivityItem[];
  loading?: boolean;
}
