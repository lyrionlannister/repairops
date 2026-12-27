import { useApiResource } from "./use-api-resource";
import { useBranch } from "./use-branch";
import { buildQuery } from "../utils/server-list";
import type { ServerListFilters } from "../types/server-list";

// Conteos de los chips: respetan la búsqueda, no el chip activo ni la página.
export const useListStats = <T,>(
  path: string,
  filters: ServerListFilters,
  options: { refreshKey: number; enabled?: boolean },
): T | null => {
  const { ready } = useBranch();
  const query = buildQuery(filters);
  const enabled = ready && (options.enabled ?? true);
  return useApiResource<T>(enabled ? `${path}?${query}` : null, options.refreshKey).data;
};
