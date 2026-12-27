import { useListParams } from "@common/hooks/use-list-params";
import { useListStats } from "@common/hooks/use-list-stats";
import type { StatusStats } from "@common/types/status-stats";
import { useState } from "react";
import { centsToAmount, toCents } from "@common/utils/money";
import { useBranchFilter } from "@common/hooks/use-branch-query";
import { useServerList } from "@common/hooks/use-server-list";
import { useCash } from "@commerce/cash/hooks/use-cash";
import { useLayaways } from "./use-layaways";
import { layawayStatusOptions, parseLayawayStatus } from "../utils/layaway-record";
import type { LayawayMethod, LayawayRecord, LayawayStatusFilter } from "../types/layaways";

export const useLayawaysPage = () => {
  const { saving, complete, cancel } = useLayaways();
  const branchId = useBranchFilter();
  const { loading: checkingCash, fetchOpenSession } = useCash();

  const { search, setSearch, param, setFilters, paging } = useListParams();
  const statusFilter = parseLayawayStatus(param("status"));
  const [completing, setCompleting] = useState<LayawayRecord | null>(null);
  const [completeAmount, setCompleteAmount] = useState("");
  const [completeMethod, setCompleteMethod] = useState<LayawayMethod>("efectivo");
  const [noCashError, setNoCashError] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);

  const list = useServerList<LayawayRecord>("/layaways", {
    paging,
    filters: { branchId, status: statusFilter === "all" ? undefined : statusFilter },
    errorText: "No pudimos cargar los apartados.",
  });
  const stats = useListStats<StatusStats>(
    "/layaways/stats",
    { branchId, search: paging.query.trim() },
    { refreshKey: list.refreshKey },
  );

  const openCompleteModal = (layaway: LayawayRecord) => {
    setCompleting(layaway);
    setCompleteAmount(centsToAmount(toCents(layaway.totalValue) - toCents(layaway.depositAmount)));
    setCompleteMethod("efectivo");
  };

  const handleComplete = async () => {
    if (!completing) return;
    // El pago entra a la caja de la sucursal del apartado, que puede no ser la activa.
    const cashSession = await fetchOpenSession(completing.localId);
    if (!cashSession) {
      setCompleting(null);
      setNoCashError(true);
      return;
    }
    setNoCashError(false);
    const ok = await complete(completing.id, cashSession.id, [
      { method: completeMethod, amount: Number(completeAmount) || 0 },
    ]);
    setCompleting(null);
    if (ok) await list.refetch();
  };

  const handleCancel = async () => {
    if (!cancelId) return;
    const ok = await cancel(cancelId);
    setCancelId(null);
    if (ok) await list.refetch();
  };

  return {
    list,
    saving: saving || checkingCash,
    search,
    setSearch,
    statusFilter,
    setStatusFilter: (status: LayawayStatusFilter) =>
      setFilters({ status: status === "all" ? undefined : status }),
    statusOptions: layawayStatusOptions(stats),
    hasFilters: list.hasSearch || statusFilter !== "all",
    isCompleting: Boolean(completing),
    closeCompleteModal: () => setCompleting(null),
    completeAmount,
    setCompleteAmount,
    completeMethod,
    setCompleteMethod,
    noCashError,
    cancelId,
    setCancelId,
    openCompleteModal,
    handleComplete,
    handleCancel,
  };
};
