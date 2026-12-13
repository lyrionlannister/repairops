import type { RoutePrefetchArgs } from "@common/types/route-prefetch";
import { ALL_BRANCHES } from "@common/utils/all-branches";
import { readStoredBranch } from "@common/utils/active-branch-storage";
import { prefetchGet } from "@common/utils/prefetch";
import { buildQuery, serverListUrl } from "@common/utils/server-list";
import { dashboardUrls } from "../home/utils/dashboard-urls";

// Se disparan al montar la ruta, en paralelo con la descarga del chunk de la vista (antes,
// los GET esperaban a que el chunk cargara y corrieran sus efectos). Las URLs deben ser
// idénticas a las de los hooks para que useApiClient las consuma.
const FIRST_PAGE_SIZE = 10;

const hasSession = () => Boolean(sessionStorage.getItem("user"));

const specificBranch = () => {
  const branch = readStoredBranch();
  return branch && branch !== ALL_BRANCHES ? branch : null;
};

const firstPage = (path: string, filters: Record<string, string | undefined>) =>
  prefetchGet(serverListUrl(path, buildQuery(filters), 1, FIRST_PAGE_SIZE));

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
    firstPage("/repair-notes", { branchId: branch === ALL_BRANCHES ? undefined : branch });
  }
};

export const repairNoteDetailPrefetch = ({ params }: RoutePrefetchArgs) => {
  if (hasSession() && params.id) {
    prefetchGet(`/repair-notes/${params.id}`);
    prefetchGet(`/repair-notes/${params.id}/items`);
    prefetchGet("/auth/employees");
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
    prefetchGet("/auth/employees");
  }
};

export const chatsPrefetch = () => {
  if (hasSession()) prefetchGet("/chats");
};
