import type { FC } from "react";
import type { CashShiftBreakdownProps } from "../props/cash-shift-breakdown-props";
import { CashBreakdownCard } from "./cash-breakdown-card";
import { CashFlowChart } from "./cash-flow-chart";
import { CashKpiRow } from "./cash-kpi-row";
import { CashShiftCard } from "./cash-shift-card";

export const CashShiftBreakdown: FC<CashShiftBreakdownProps> = ({ screen }) => {
  const { insights, session, summary, branchName } = screen;
  if (!session || !insights.shift) return null;

  const breakdowns = (
    <>
      <CashBreakdownCard
        title="Por método"
        subtitle="Cómo se cobró y pagó"
        rows={insights.methods}
        emptyText="Sin movimientos todavía."
      />
      <CashBreakdownCard
        title="Por origen"
        subtitle="De dónde vino el dinero"
        rows={insights.origins}
        emptyText="Sin movimientos todavía."
      />
    </>
  );

  return (
    <div className="flex shrink-0 flex-col gap-4 xl:gap-6">
      <CashKpiRow openingBalance={session.openingBalance} summary={summary} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 xl:gap-6">
        <CashShiftCard shift={insights.shift} branchName={branchName} />
        {insights.amountsHidden ? (
          breakdowns
        ) : (
          <div className="min-w-0 lg:col-span-2">
            <CashFlowChart flow={insights.flow} />
          </div>
        )}
      </div>
      {!insights.amountsHidden && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:gap-6">{breakdowns}</div>
      )}
    </div>
  );
};
