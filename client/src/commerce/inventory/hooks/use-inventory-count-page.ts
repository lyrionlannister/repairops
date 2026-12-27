import { useEffect, useMemo, useState } from "react";
import { useBranches } from "@identity/branches/hooks/use-branches";
import { useBranch } from "@common/hooks/use-branch";
import { usePaginatedList } from "@common/hooks/use-paginated-list";
import type { CountTab, LineDraft } from "../types/inventory-count-page";
import type { InventoryCountItemRecord } from "../types/inventory-counts";
import {
  countProgress,
  countTabOptions,
  filterCountLines,
  parseCountedQuantity,
} from "../utils/count-lines";
import { useInventoryCounts } from "./use-inventory-counts";
import { useOpenCountLookup } from "./use-open-count-lookup";

export const countInputId = (lineId: string): string => `count-${lineId}`;

export const useInventoryCountPage = () => {
  const { branches, fetchAll: fetchBranches } = useBranches();
  const { workingBranchId, canSwitch } = useBranch();
  const { count, loading, saving, missingReasonItemIds, open, fetchById, setCounted, close } =
    useInventoryCounts();
  const [pickedBranchId, setBranchId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<CountTab>("pending");
  const [savingLineId, setSavingLineId] = useState<string | null>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);

  const branchId = pickedBranchId || workingBranchId || "";
  const lookup = useOpenCountLookup(branchId);
  const lines = useMemo(() => count?.items ?? [], [count]);
  const missingIds = useMemo(() => new Set(missingReasonItemIds), [missingReasonItemIds]);
  const isOpen = count?.status === "open";
  const visibleTab = isOpen ? tab : "all";
  const visibleLines = useMemo(
    () => filterCountLines(lines, visibleTab, search, missingIds),
    [lines, visibleTab, search, missingIds],
  );
  const pagination = usePaginatedList(visibleLines);

  useEffect(() => {
    fetchBranches();
  }, [fetchBranches]);

  useEffect(() => {
    if (missingReasonItemIds.length > 0) {
      setTab("reason");
      setSearch("");
    }
  }, [missingReasonItemIds]);

  const draftFor = (line: InventoryCountItemRecord): LineDraft =>
    drafts[line.id] ?? {
      countedQuantity: line.countedQuantity === null ? "" : String(line.countedQuantity),
      reason: line.reason ?? "",
    };

  const updateDraft = (line: InventoryCountItemRecord, patch: Partial<LineDraft>) =>
    setDrafts((prev) => ({ ...prev, [line.id]: { ...draftFor(line), ...patch } }));

  const saveLine = async (line: InventoryCountItemRecord) => {
    const draft = draftFor(line);
    const quantity = parseCountedQuantity(draft.countedQuantity);
    if (quantity === null || savingLineId) return;
    const next = pagination.pageItems[pagination.pageItems.indexOf(line) + 1];
    setSavingLineId(line.id);
    const ok = await setCounted(line.id, quantity, draft.reason.trim() || undefined);
    setSavingLineId(null);
    if (!ok) return;
    setDrafts((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => id !== line.id)),
    );
    if (next) requestAnimationFrame(() => document.getElementById(countInputId(next.id))?.focus());
  };

  return {
    branches: canSwitch ? branches : branches.filter(({ id }) => id === workingBranchId),
    branchId,
    setBranchId,
    count,
    isOpen,
    saving: saving || loading,
    lookup,
    startCount: async () => {
      if (!branchId) return;
      if (lookup.status === "failed") return lookup.retry();
      setDrafts({});
      setTab("pending");
      if (lookup.openCount) return fetchById(lookup.openCount.id);
      if (!(await open(branchId))) lookup.retry();
    },
    search,
    setSearch,
    tab: visibleTab,
    setTab,
    tabOptions: countTabOptions(lines, missingIds),
    progress: countProgress(lines),
    missingIds,
    pagination,
    draftFor,
    updateDraft,
    saveLine,
    savingLineId,
    confirmingClose,
    setConfirmingClose,
    closeCount: async () => {
      await close();
      setConfirmingClose(false);
    },
  };
};
