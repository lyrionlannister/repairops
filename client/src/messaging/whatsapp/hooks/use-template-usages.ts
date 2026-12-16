import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { usePermissions } from "@common/hooks/use-permissions";
import type { TemplateUsageList } from "../types/whatsapp-template";

const EMPTY: TemplateUsageList = { triggers: [], candidates: [] };

export const useTemplateUsages = () => {
  const { apiClient } = useApiClient();
  const { can } = usePermissions();
  const [list, setList] = useState<TemplateUsageList>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [savingEvent, setSavingEvent] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiClient("/whatsapp/template-usages").catch(() => null);
    if (res?.ok) setList((await res.json()) as TemplateUsageList);
    setLoading(false);
  }, [apiClient]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (event: string, catalogEntryId: string, enabled: boolean) => {
    setSavingEvent(event);
    const path = `/whatsapp/template-usages/${encodeURIComponent(event)}`;
    await apiClient(
      path,
      catalogEntryId
        ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ catalogEntryId, enabled }) }
        : { method: "DELETE" },
    ).catch(() => null);
    await load();
    setSavingEvent(null);
  };

  return { ...list, loading, savingEvent, canEdit: can("whatsapp.manage"), save };
};
