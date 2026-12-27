import { useSearchParams } from "react-router";
import { applyListParams } from "@common/utils/list-params";
import type { CustomerTab } from "../types/customer-history-card";
import { parseCustomerTab } from "../utils/history-rows";

export const useCustomerTabs = () => {
  const [params, setParams] = useSearchParams();
  return {
    tab: parseCustomerTab(params.get("tab")),
    setTab: (tab: CustomerTab) =>
      setParams((current) => applyListParams(current, { tab: tab === "notes" ? undefined : tab }), {
        replace: true,
      }),
  };
};
