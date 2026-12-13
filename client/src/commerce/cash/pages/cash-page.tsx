import { PageShell } from "@common/components/page-shell/page-shell";
import { CashBoard } from "../components/cash-board";
import { CASH_PAGE_META } from "../utils/page-meta";

export const CashPage = () => (
  <PageShell {...CASH_PAGE_META}>
    <CashBoard />
  </PageShell>
);
