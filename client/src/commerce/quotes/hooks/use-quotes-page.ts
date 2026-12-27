import { useState } from "react";
import { useServerList } from "@common/hooks/use-server-list";
import { useBranchFilter } from "@common/hooks/use-branch-query";
import { useListParams } from "@common/hooks/use-list-params";
import { useListStats } from "@common/hooks/use-list-stats";
import type { StatusStats } from "@common/types/status-stats";
import { parseQuoteStatus, quoteStatusOptions } from "../utils/quote-record";
import type { QuoteStatus } from "../types/quotes";
import type { QuoteListItem } from "../types/quotes-page";

export const useQuotesPage = ({
  deleteQuote,
  setStatus,
}: {
  deleteQuote: (id: string) => Promise<boolean>;
  setStatus: (id: string, status: QuoteStatus) => Promise<boolean>;
}) => {
  const { search, setSearch, param, setFilters, paging } = useListParams();
  const statusFilter = parseQuoteStatus(param("status"));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const branchId = useBranchFilter();

  const list = useServerList<QuoteListItem>("/quotes", {
    paging,
    filters: { branchId, status: statusFilter === "all" ? undefined : statusFilter },
    errorText: "No pudimos cargar las cotizaciones.",
  });
  const stats = useListStats<StatusStats>(
    "/quotes/stats",
    { branchId, search: paging.query.trim() },
    { refreshKey: list.refreshKey },
  );

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    const ok = await deleteQuote(id);
    setDeletingId(null);
    if (ok) await list.refetch();
  };

  const handleStatusChange = async (id: string, status: QuoteStatus) => {
    if (await setStatus(id, status)) await list.refetch();
  };

  return {
    search,
    setSearch,
    statusFilter,
    setStatusFilter: (status: QuoteStatus | "all") =>
      setFilters({ status: status === "all" ? undefined : status }),
    statusOptions: quoteStatusOptions(stats),
    deletingId,
    list,
    hasFilters: list.hasSearch || statusFilter !== "all",
    handleDelete,
    handleStatusChange,
  };
};
