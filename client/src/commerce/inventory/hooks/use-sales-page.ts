import { useSearchParams } from "react-router";
import { useState } from "react";
import { useServerList } from "@common/hooks/use-server-list";
import { useBranchFilter } from "@common/hooks/use-branch-query";
import type { Sale } from "../types/sales";

export const useSalesPage = () => {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const branchId = useBranchFilter();
  const list = useServerList<Sale>("/sales", {
    search,
    filters: { branchId },
    errorText: "No pudimos cargar las ventas.",
  });
  return { search, setSearch, list };
};
