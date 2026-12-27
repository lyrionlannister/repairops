import { useState } from "react";
import type { FC } from "react";
import { ChevronDown } from "lucide-react";
import { useMediaQuery } from "@common/hooks/use-media-query";
import { useCashScreen } from "../hooks/use-cash-screen";
import type { CashBoardProps } from "../props/cash-board-props";
import { OpenCashForm } from "./open-cash-form";
import { LastCutCard } from "./last-cut-card";
import { VarianceStatsRow } from "./variance-stats-row";
import { CutHistoryTable } from "./cut-history-table";
import { CashShiftBreakdown } from "./cash-shift-breakdown";
import { CashSummaryBar } from "./cash-summary-bar";
import { CashMovementsTable } from "./cash-movements-table";
import { RegisterMovementModal } from "./register-movement-modal";
import { CloseCashModal } from "./close-cash-modal";

export const CashBoard: FC<CashBoardProps> = ({ branchId }) => {
  const screen = useCashScreen(branchId);
  const { insights, cuts, pagination } = screen;
  const isWide = useMediaQuery("(min-width: 80rem)");
  const [showBreakdown, setShowBreakdown] = useState(false);
  if (screen.loading && !screen.session) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Cargando caja...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 xl:gap-6">
      {screen.session && insights.shift ? (
        <>
          <CashSummaryBar
            shift={insights.shift}
            summary={screen.summary}
            amountsHidden={insights.amountsHidden}
            onIncome={screen.openIncome}
            onExpense={screen.openExpense}
            onClose={() => screen.setIsCloseOpen(true)}
          />

          {!isWide && (
            <>
              <button
                type="button"
                aria-expanded={showBreakdown}
                onClick={() => setShowBreakdown((shown) => !shown)}
                className="flex min-h-11 items-center justify-center gap-1.5 self-start rounded-lg px-3 text-sm font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/10"
              >
                {showBreakdown ? "Ocultar desglose" : "Ver desglose"}
                <ChevronDown
                  aria-hidden
                  className={`size-4 transition-transform ${showBreakdown ? "rotate-180" : ""}`}
                />
              </button>
              {showBreakdown && <CashShiftBreakdown screen={screen} />}
            </>
          )}

          <CashMovementsTable
            rows={insights.rows}
            pageItems={pagination.pageItems}
            totalMovements={insights.shift.movementCount}
            filters={insights.filters}
            hasFilters={insights.hasFilters}
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            onFilterChange={insights.setFilter}
            onClearFilters={insights.clearFilters}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            onRegisterIncome={screen.openIncome}
          />

          {isWide && <CashShiftBreakdown screen={screen} />}
        </>
      ) : (
        <div
          className={`grid shrink-0 grid-cols-1 items-start gap-6 ${cuts.canAudit ? "lg:grid-cols-3" : "max-w-xl"}`}
        >
          <div className="space-y-6">
            {cuts.lastCut && (
              <LastCutCard
                cut={cuts.lastCut}
                justClosed={screen.justClosed}
                onPrint={screen.openCut}
                onDismiss={screen.dismissClosed}
              />
            )}
            <OpenCashForm
              openingBalance={screen.openingBalance}
              suggestedBalance={screen.suggestedBalance}
              openerName={screen.openerName}
              saving={screen.saving}
              onOpeningBalanceChange={screen.setOpeningBalance}
              onSubmit={screen.handleOpen}
            />
          </div>
          {cuts.canAudit && (
            <div className="min-w-0 space-y-6 lg:col-span-2">
              {cuts.stats && <VarianceStatsRow stats={cuts.stats} />}
              <CutHistoryTable
                cuts={cuts.history.items}
                loading={cuts.history.loading}
                error={cuts.history.error}
                onRetry={() => void cuts.history.refetch()}
                pagination={{
                  page: cuts.history.page,
                  pageSize: cuts.history.pageSize,
                  totalPages: cuts.history.totalPages,
                  totalItems: cuts.history.total,
                  startIndex: cuts.history.startIndex,
                  onPageChange: cuts.history.setPage,
                  onPageSizeChange: cuts.history.setPageSize,
                }}
                onView={screen.openCut}
              />
            </div>
          )}
        </div>
      )}

      <RegisterMovementModal
        isOpen={screen.isMovementOpen}
        movementForm={screen.movementForm}
        saving={screen.saving}
        cashRoundingUnit={screen.local?.cashRoundingUnit}
        onClose={() => {
          screen.setIsMovementOpen(false);
          screen.clearError();
        }}
        onFormChange={screen.setMovementForm}
        onSubmit={screen.handleRegisterMovement}
      />

      <CloseCashModal
        isOpen={screen.isCloseOpen}
        closingBalance={screen.closingBalance}
        closeReason={screen.closeReason}
        closeAuthorizedByEmployeeId={screen.closeAuthorizedByEmployeeId}
        showCloseReasonField={screen.showCloseReasonField}
        showCloseAuthorizerField={screen.showCloseAuthorizerField}
        saving={screen.saving}
        onClosingBalanceChange={screen.setClosingBalance}
        onCloseReasonChange={screen.setCloseReason}
        onCloseAuthorizedByEmployeeIdChange={screen.setCloseAuthorizedByEmployeeId}
        onCancel={screen.handleCancelClose}
        onSubmit={screen.handleClose}
      />
    </div>
  );
};
