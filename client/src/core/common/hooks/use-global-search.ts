import { useEffect, useMemo, useState } from "react";
import { SEARCH_SOURCES } from "../../../config/app/search/search-sources";
import type { SearchGroup, SearchSource } from "../../../config/app/search/types/search-source";
import type { PageResponse } from "../types/server-list";
import { SEARCH_DEBOUNCE_MS, buildQuery, serverListUrl } from "../utils/server-list";
import { useApiClient } from "./use-api-client";
import { useBranchFilter } from "./use-branch-query";
import { usePermissions } from "./use-permissions";

export const MIN_SEARCH_LENGTH = 2;
const HITS_PER_GROUP = 3;

export const useGlobalSearch = () => {
  const { apiClient } = useApiClient();
  const { canAny } = usePermissions();
  const branchId = useBranchFilter();
  const [search, setSearch] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [answered, setAnswered] = useState("");
  const [failed, setFailed] = useState(false);
  const sources = useMemo(
    () => SEARCH_SOURCES.filter((source) => canAny(...source.permissions)),
    [canAny],
  );
  const query = search.trim();
  const enabled = query.length >= MIN_SEARCH_LENGTH;

  useEffect(() => {
    if (!enabled) return;
    let stale = false;

    const load = async (source: SearchSource): Promise<SearchGroup> => {
      const filters = buildQuery({ branchId: source.byBranch ? branchId : undefined });
      const response = await apiClient(serverListUrl(source.path, filters, 1, HITS_PER_GROUP, query));
      if (!response.ok) throw new Error();
      const data = (await response.json()) as PageResponse<never>;
      return {
        key: source.key,
        label: source.label,
        hits: data.items.map(source.toHit),
        total: data.total,
        allHref: source.allHref(query),
      };
    };

    const timer = setTimeout(async () => {
      const results = await Promise.allSettled(sources.map(load));
      if (stale) return;
      setGroups(
        results.flatMap((result) =>
          result.status === "fulfilled" && result.value.total > 0 ? [result.value] : [],
        ),
      );
      setFailed(results.some((result) => result.status === "rejected"));
      setAnswered(query);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [apiClient, branchId, enabled, query, sources]);

  return {
    available: sources.length > 0,
    search,
    setSearch,
    enabled,
    loading: enabled && answered !== query,
    groups: enabled ? groups : [],
    failed,
  };
};
