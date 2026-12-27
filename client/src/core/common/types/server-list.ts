import type { ServerListPaging } from "./list-params";

export interface PageResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type ServerListFilters = Record<string, string | null | undefined>;

export interface ServerListOptions {
  search?: string;
  filters?: ServerListFilters;
  errorText: string;
  enabled?: boolean;
  initialPageSize?: number;
  // Página y búsqueda controladas desde fuera (useListParams); sin esto son estado local.
  paging?: ServerListPaging;
}

export interface AsyncSearchOptions {
  enabled?: boolean;
  limit?: number;
}
