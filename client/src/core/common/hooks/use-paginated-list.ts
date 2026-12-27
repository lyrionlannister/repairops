import { useMemo, useState } from "react";
import { DEFAULT_PAGE_SIZE } from "../utils/list-params";
import type { ListPaging } from "../types/list-params";

// Pagina un array ya filtrado/ordenado en memoria. currentPage se recorta
// contra totalPages en cada render (nunca con useEffect) para que, si una
// busqueda reduce el total y la pagina actual queda fuera de rango, se
// vea la ultima pagina valida sin un render de mas mostrando una lista vacia.
export const usePaginatedList = <T,>(items: T[], paging?: ListPaging) => {
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(DEFAULT_PAGE_SIZE);
  const page = paging?.page ?? localPage;
  const pageSize = paging?.pageSize ?? localPageSize;
  const setPage = paging?.setPage ?? setLocalPage;

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;

  const pageItems = useMemo(
    () => items.slice(startIndex, startIndex + pageSize),
    [items, startIndex, pageSize],
  );

  const setPageSize =
    paging?.setPageSize ??
    ((size: number) => {
      setLocalPageSize(size);
      setLocalPage(1);
    });

  return { page: currentPage, setPage, pageSize, setPageSize, totalPages, totalItems, startIndex, pageItems };
};
