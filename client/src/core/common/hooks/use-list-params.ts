import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { SEARCH_DEBOUNCE_MS } from "../utils/server-list";
import { DEFAULT_PAGE_SIZE, applyListParams, readPage, readPageSize } from "../utils/list-params";
import type { ListParamValues, ServerListPaging } from "../types/list-params";

// Búsqueda, filtros y página viven en la URL: al abrir un registro y regresar, la lista
// aparece donde estaba.
export const useListParams = () => {
  const [params, setParams] = useSearchParams();
  const query = params.get("search") ?? "";
  const [search, setSearch] = useState(query);
  const written = useRef(query);

  const patch = useCallback(
    (values: ListParamValues) =>
      setParams((current) => applyListParams(current, values), { replace: true }),
    [setParams],
  );
  const latestPatch = useRef(patch);
  useEffect(() => {
    latestPatch.current = patch;
  });

  // Un enlace que cambia ?search= con la pantalla ya abierta sí actualiza el campo.
  useEffect(() => {
    if (query === written.current) return;
    written.current = query;
    setSearch(query);
  }, [query]);

  useEffect(() => {
    if (search === written.current) return;
    const timer = setTimeout(() => {
      written.current = search;
      latestPatch.current({ search: search.trim() ? search : undefined, page: undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const setPage = useCallback(
    (page: number) => patch({ page: page > 1 ? String(page) : undefined }),
    [patch],
  );

  const paging: ServerListPaging = {
    query,
    page: readPage(params),
    pageSize: readPageSize(params),
    setPage,
    setPageSize: (size) =>
      patch({ size: size === DEFAULT_PAGE_SIZE ? undefined : String(size), page: undefined }),
  };

  return {
    search,
    setSearch,
    param: (key: string) => params.get(key),
    setFilters: (values: ListParamValues) => patch({ ...values, page: undefined }),
    paging,
  };
};
