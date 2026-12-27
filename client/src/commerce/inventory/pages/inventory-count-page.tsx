import { Lock } from "lucide-react";
import { PageShell } from "@common/components/page-shell/page-shell";
import { Button } from "@ui/button/button";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { EmptyState } from "@ui/table/empty-state";
import { TablePaginationFooter } from "@ui/table/table-pagination-footer";
import { CountLine } from "../components/count-line";
import { CountToolbar } from "../components/count-toolbar";
import { OpenCountForm } from "../components/open-count-form";
import { useInventoryCountPage } from "../hooks/use-inventory-count-page";
import { missingReason } from "../utils/count-lines";

export const InventoryCountPage: React.FC = () => {
  const screen = useInventoryCountPage();
  const { count, isOpen, progress, pagination } = screen;

  return (
    <PageShell
      title={count ? `Conteo #${count.countNumber}` : "Conteo de inventario"}
      description="Captura lo que cuentas físicamente. El esperado no se muestra hasta cerrar el conteo."
      action={
        count &&
        !isOpen && (
          <span className="inline-flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
            <Lock className="size-4" aria-hidden />
            Cerrado
          </span>
        )
      }
    >
      {!count && (
        <OpenCountForm
          branches={screen.branches}
          branchId={screen.branchId}
          saving={screen.saving}
          onBranchChange={screen.setBranchId}
          lookupStatus={screen.lookup.status}
          openCountNumber={screen.lookup.openCount?.countNumber}
          onStart={() => void screen.startCount()}
        />
      )}

      {count && (
        <>
          <CountToolbar
            search={screen.search}
            onSearchChange={screen.setSearch}
            tab={screen.tab}
            tabOptions={screen.tabOptions}
            onTabChange={screen.setTab}
            isOpen={isOpen}
            progress={progress}
          />

          <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
            {pagination.pageItems.length === 0 ? (
              <EmptyState
                title="Sin productos en esta vista."
                description="Cambia la búsqueda o el filtro para ver los demás."
              />
            ) : (
              <>
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {pagination.pageItems.map((line) => (
                    <CountLine
                      key={line.id}
                      line={line}
                      draft={screen.draftFor(line)}
                      isOpen={isOpen}
                      needsReason={missingReason(line, screen.missingIds)}
                      saving={screen.savingLineId !== null}
                      onDraftChange={(patch) => screen.updateDraft(line, patch)}
                      onSave={() => void screen.saveLine(line)}
                    />
                  ))}
                </ul>
                <TablePaginationFooter
                  page={pagination.page}
                  pageSize={pagination.pageSize}
                  totalPages={pagination.totalPages}
                  totalItems={pagination.totalItems}
                  startIndex={pagination.startIndex}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                />
              </>
            )}
          </div>

          {isOpen && (
            <div className="sticky -bottom-4 z-10 bg-gray-50 py-3 md:-bottom-6 xl:bottom-0 dark:bg-gray-950">
              <Button
                variant="primary"
                className="min-h-11 w-full"
                onClick={() => screen.setConfirmingClose(true)}
                disabled={screen.saving || progress.counted === 0}
              >
                {progress.counted === 0
                  ? "Cuenta al menos un producto para cerrar"
                  : "Revisar y cerrar conteo"}
              </Button>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={screen.confirmingClose}
        title="Cerrar conteo"
        message={`Contaste ${progress.counted} de ${progress.total} productos. ${
          progress.pending > 0
            ? `Los ${progress.pending} sin contar conservan su existencia actual.`
            : "No falta ninguno."
        } Al cerrar se ajusta el inventario y ya no se puede editar.`}
        confirmLabel="Cerrar conteo"
        loading={screen.saving}
        onConfirm={() => void screen.closeCount()}
        onClose={() => screen.setConfirmingClose(false)}
      />
    </PageShell>
  );
};
