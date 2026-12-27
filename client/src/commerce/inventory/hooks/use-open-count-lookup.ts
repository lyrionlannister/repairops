import type { OpenCountLookupResult } from "../types/inventory-count-page";
import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { OpenCountLookupStatus } from "../types/inventory-count-page";
import type { InventoryCountRecord } from "../types/inventory-counts";

export const useOpenCountLookup = (branchId: string) => {
  const { apiClient } = useApiClient();
  const [result, setResult] = useState<OpenCountLookupResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!branchId) return;
    let ignore = false;
    const lookup = async () => {
      try {
        const res = await apiClient(`/inventory/counts/open?branchId=${encodeURIComponent(branchId)}`);
        const openCount = res.ok ? ((await res.json()) as InventoryCountRecord | null) : null;
        if (!ignore) setResult({ branchId, openCount, failed: !res.ok });
      } catch {
        if (!ignore) setResult({ branchId, openCount: null, failed: true });
      }
    };
    void lookup();
    return () => {
      ignore = true;
    };
  }, [apiClient, branchId, attempt]);

  const retry = useCallback(() => {
    setResult(null);
    setAttempt((prev) => prev + 1);
  }, []);

  const current = result?.branchId === branchId ? result : null;
  const settled: OpenCountLookupStatus = current?.failed ? "failed" : "ready";
  const status: OpenCountLookupStatus = current || !branchId ? settled : "checking";

  return { status, openCount: current?.openCount ?? null, retry };
};
