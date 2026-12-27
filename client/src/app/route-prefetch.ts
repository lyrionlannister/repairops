import type { RoutePrefetchArgs } from "@common/types/route-prefetch";
import { ALL_BRANCHES } from "@common/utils/all-branches";
import { readStoredBranch } from "@common/utils/active-branch-storage";
import { peekPrefetched, prefetchGet, prefetchJson } from "@common/utils/prefetch";
import { DEFAULT_STATUS_FILTER } from "../commerce/repair-notes/utils/status-filter";
import { DEFAULT_PAGE_SIZE } from "@common/utils/list-params";
import { buildQuery, serverListUrl } from "@common/utils/server-list";
import { dashboardUrls } from "../home/utils/dashboard-urls";

// Se disparan al montar la ruta, en paralelo con la descarga del chunk de la vista (antes,
// los GET esperaban a que el chunk cargara y corrieran sus efectos). Las URLs deben ser
// idénticas a las de los hooks para que useApiClient las consuma.

const hasSession = () => Boolean(sessionStorage.getItem("user"));

const hasPermission = (permission: string): boolean => {
  try {
    const user = JSON.parse(sessionStorage.getItem("user") ?? "null") as { permissions?: string[] } | null;
    return Boolean(user?.permissions?.includes(permission));
  } catch {
    return false;
  }
};

const specificBranch = () => {
  const branch = readStoredBranch();
  return branch && branch !== ALL_BRANCHES ? branch : null;
};

const firstPage = (path: string, filters: Record<string, string | undefined>) =>
  prefetchGet(serverListUrl(path, buildQuery(filters), 1, DEFAULT_PAGE_SIZE));

export const dashboardPrefetch = () => {
  const branch = readStoredBranch();
  if (hasSession() && branch) {
    const urls = dashboardUrls(branch, new Date().getFullYear());
    prefetchGet(urls.summary);
    prefetchGet(urls.daily);
    prefetchGet(urls.monthly);
  }
};

export const repairNotesPrefetch = ({ search }: RoutePrefetchArgs) => {
  const branch = readStoredBranch();
  if (hasSession() && branch && !search) {
    firstPage("/repair-notes", {
      branchId: branch === ALL_BRANCHES ? undefined : branch,
      status: DEFAULT_STATUS_FILTER,
    });
  }
};

export const repairNoteDetailPrefetch = ({ params }: RoutePrefetchArgs) => {
  if (hasSession() && params.id) {
    prefetchGet(`/repair-notes/${params.id}`);
    prefetchGet(`/repair-notes/${params.id}/items`);
    if (hasPermission("staff.list")) prefetchGet("/auth/employees");
    prefetchGet("/service-types");
  }
};

export const inventoryPrefetch = () => {
  const branch = specificBranch();
  if (hasSession() && branch) firstPage("/inventory", { branchId: branch });
};

export const quickSalePrefetch = () => {
  const branch = specificBranch();
  if (hasSession() && branch) {
    prefetchGet("/local");
    prefetchGet(`/cash/sessions/open?localId=${encodeURIComponent(branch)}`);
    if (hasPermission("staff.list")) prefetchGet("/auth/employees");
  }
};

export const chatsPrefetch = () => {
  if (hasSession()) prefetchGet("/chats");
};


// Movimientos y resumen dependen del id de la sesión abierta: se piden en cuanto llega, sin
// esperar al chunk de la vista (que trae ApexCharts y es el más pesado).
export const cashPrefetch = () => {
  const branch = specificBranch();
  if (!hasSession() || !branch) return;
  const query = `?branchId=${encodeURIComponent(branch)}`;
  const openSession = `/cash/sessions/open?localId=${encodeURIComponent(branch)}`;
  prefetchGet("/local");
  if (hasPermission("staff.list")) prefetchGet("/auth/employees");
  prefetchGet(`/cash/cuts/last${query}`);
  if (hasPermission("cash.authorize-variance")) {
    prefetchGet(`/cash/cuts/variance-stats${query}`);
    firstPage("/cash/cuts", { branchId: branch });
  }
  void prefetchJson(openSession).then(() => {
    const session = peekPrefetched<{ id?: string } | null>(openSession);
    if (!session?.id) return;
    prefetchGet(`/cash/sessions/${session.id}/movements`);
    prefetchGet(`/cash/sessions/${session.id}/summary`);
  });
};
