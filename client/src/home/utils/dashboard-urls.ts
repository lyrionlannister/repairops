import { ALL_BRANCHES } from "@common/contexts/branch-context";

// "Todas" (solo owner) no manda branchId: el API suma todas las sucursales.
export const dashboardUrls = (activeBranchId: string | null, year: number) => {
  const branchQuery =
    activeBranchId && activeBranchId !== ALL_BRANCHES
      ? `&branchId=${encodeURIComponent(activeBranchId)}`
      : "";
  return {
    summary: `/dashboard/summary?${branchQuery.slice(1)}`,
    daily: `/dashboard/series?granularity=day${branchQuery}`,
    monthly: `/dashboard/series?granularity=month&year=${year}${branchQuery}`,
  };
};
