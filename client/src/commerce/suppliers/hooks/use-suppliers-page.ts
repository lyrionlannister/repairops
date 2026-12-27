import { useMemo } from "react";
import { useListParams } from "@common/hooks/use-list-params";
import { usePaginatedList } from "@common/hooks/use-paginated-list";
import { matchesSearch } from "@common/utils/fold-text";
import type { Supplier } from "../types/suppliers";

export const useSuppliersPage = (suppliers: Supplier[]) => {
  const { search, setSearch, paging } = useListParams();

  const filteredSuppliers = useMemo(() => {
    return suppliers.filter((supplier) =>
      matchesSearch(paging.query, supplier.name, supplier.phone),
    );
  }, [paging.query, suppliers]);
  const pagination = usePaginatedList(filteredSuppliers, paging);

  return { search, setSearch, pagination };
};
