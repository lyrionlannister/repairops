import type { ListParamValues } from "../types/list-params";

export const PAGE_SIZES = [15, 30, 50];
export const DEFAULT_PAGE_SIZE = PAGE_SIZES[0]!;

export const applyListParams = (current: URLSearchParams, values: ListParamValues): URLSearchParams => {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(values)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
};

export const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
};

export const readPageSize = (params: URLSearchParams): number => {
  const size = Number(params.get("size"));
  return PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE;
};
