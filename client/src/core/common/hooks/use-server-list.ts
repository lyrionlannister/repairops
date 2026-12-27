import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApiClient } from "./use-api-client";
import { useBranch } from "./use-branch";
import { readApiError } from "../utils/api-error";
import { SEARCH_DEBOUNCE_MS, buildQuery, serverListUrl } from "../utils/server-list";
import { DEFAULT_PAGE_SIZE } from "../utils/list-params";
import type { PageResponse, ServerListOptions } from "../types/server-list";

// Lista paginada y filtrada en el servidor: una pantalla con miles de filas descarga
// solo la pagina visible. La respuesta de una peticion vieja (busqueda que ya cambio)
// se descarta, y si el total se reduce la pagina actual se recorta a la ultima valida.
export const useServerList = <T>(path: string, options: ServerListOptions) => {
  const { apiClient } = useApiClient();
  const { search = "", filters, errorText, initialPageSize = DEFAULT_PAGE_SIZE, paging } = options;
  const { ready: branchReady } = useBranch();
  // Con filtro de sucursal se espera a /branches: antes se pedía la lista sin branchId y
  // otra vez al resolverse la sucursal activa.
  const enabled = (options.enabled ?? true) && (!(filters && "branchId" in filters) || branchReady);
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(initialPageSize);
  const [localSearch, setLocalSearch] = useState(search);
  const page = paging?.page ?? localPage;
  const pageSize = paging?.pageSize ?? localPageSize;
  const setPage = paging?.setPage ?? setLocalPage;
  const debouncedSearch = paging?.query ?? localSearch;
  const [refreshKey, setRefreshKey] = useState(0);
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(options.enabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const filterKey = useMemo(() => buildQuery(filters ?? {}), [filters]);

  useEffect(() => {
    const timer = setTimeout(() => setLocalSearch(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // La primera consulta respeta la página que trae la URL; solo un cambio posterior de
  // filtro, búsqueda o sucursal regresa a la primera.
  const listKey = `${path}?${filterKey}&${debouncedSearch}`;
  const lastListKey = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const changed = lastListKey.current !== null && lastListKey.current !== listKey;
    lastListKey.current = listKey;
    if (changed && page !== 1) setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, enabled]);

  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient(serverListUrl(path, filterKey, page, pageSize, debouncedSearch));
      if (!response.ok) throw new Error(await readApiError(response, errorText));
      const data = (await response.json()) as PageResponse<T>;
      if (seq !== requestSeq.current) return;
      const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(err instanceof Error ? err.message : errorText);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
    // setPage cambia con cada navegación: como dependencia repetiría la consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiClient, path, filterKey, page, pageSize, debouncedSearch, errorText, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  const refetch = useCallback(() => {
    setRefreshKey((key) => key + 1);
    return load();
  }, [load]);

  const setPageSize =
    paging?.setPageSize ??
    ((size: number) => {
      setLocalPageSize(size);
      setLocalPage(1);
    });

  return {
    items,
    setItems,
    total,
    loading,
    error,
    refetch,
    refreshKey,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    startIndex: (page - 1) * pageSize,
    hasSearch: Boolean(debouncedSearch.trim()),
  };
};
