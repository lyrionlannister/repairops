import { useState } from "react";
import { useListParams } from "@common/hooks/use-list-params";
import { useServerList } from "@common/hooks/use-server-list";
import type { Customer, CustomerCreditFilter } from "../types/customers";
import { parseCreditFilter } from "../utils/overdue";

export const useCustomersPage = ({ remove }: { remove: (id: string) => Promise<boolean> }) => {
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const { search, setSearch, param, setFilters, paging } = useListParams();
  const creditFilter = parseCreditFilter(param("credit"));

  const list = useServerList<Customer>("/customers", {
    paging,
    filters: { credit: creditFilter === "all" ? undefined : creditFilter },
    errorText: "No pudimos cargar los clientes.",
  });

  const handleDelete = async (id: string) => {
    const ok = await remove(id);
    setDeleteConfirmId(null);
    if (ok) await list.refetch();
  };

  return {
    deleteConfirmId,
    setDeleteConfirmId,
    search,
    setSearch,
    creditFilter,
    setCreditFilter: (credit: CustomerCreditFilter) =>
      setFilters({ credit: credit === "all" ? undefined : credit }),
    list,
    hasFilters: list.hasSearch || creditFilter !== "all",
    handleDelete,
  };
};
