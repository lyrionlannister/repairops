import type { ServerListFilters } from "../types/server-list";

export const SEARCH_DEBOUNCE_MS = 300;

// Mismo tope que MAX_PAGE_SIZE del API (page-query.dto.ts): mas alto, el API responde 400.
export const MAX_PAGE_SIZE = 100;

// Orden estable de claves: el mismo filtro produce siempre la misma cadena, asi la
// cadena sirve de dependencia de efectos sin re-disparar por un objeto nuevo.
export const serverListUrl = (
  path: string,
  filterKey: string,
  page: number,
  pageSize: number,
  search = "",
): string => {
  const params = new URLSearchParams(filterKey);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  if (search.trim()) params.set("search", search.trim());
  return `${path}?${params.toString()}`;
};

export const buildQuery = (filters: ServerListFilters): string => {
  const params = new URLSearchParams();
  for (const key of Object.keys(filters).sort()) {
    const value = filters[key];
    if (value !== undefined && value !== null && value !== "") params.set(key, value);
  }
  return params.toString();
};
