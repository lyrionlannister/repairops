import { Plus } from "lucide-react";
import { useNavigate } from "react-router";

import { Button } from "@ui/button/button";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { PageShell } from "@common/components/page-shell/page-shell";
import { usePermissions } from "@common/hooks/use-permissions";

import { useCustomers } from "../hooks/use-customers";
import { useCustomersPage } from "../hooks/use-customers-page";
import { CustomersTable } from "../components/customers-table";
import { CREDIT_FILTER_OPTIONS } from "../utils/overdue";

export const CustomersPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const { saving, remove } = useCustomers();
  const {
    deleteConfirmId,
    setDeleteConfirmId,
    search,
    setSearch,
    creditFilter,
    setCreditFilter,
    list,
    hasFilters,
    handleDelete,
  } = useCustomersPage({ remove });

  return (
    <PageShell
      title="Clientes"
      description="Gestiona el catálogo de clientes y su historial de equipos."
      action={
        can("customers.write") && (
          <Button variant="primary" onClick={() => navigate("/commerce/customers/new")}>
            <Plus className="mr-1.5 size-4" />
            Nuevo cliente
          </Button>
        )
      }
    >
      <ListToolbar
        search={{ value: search, onChange: setSearch, placeholder: "Nombre, teléfono o correo" }}
      >
        <FilterChips
          label="Filtrar por crédito"
          options={CREDIT_FILTER_OPTIONS}
          value={creditFilter}
          onChange={setCreditFilter}
        />
      </ListToolbar>

      <CustomersTable
        error={list.items.length === 0 ? list.error : null}
        onRetry={() => void list.refetch()}
        canEdit={can("customers.write")}
        canDelete={can("customers.delete")}
        loading={list.loading}
        hasFilters={hasFilters}
        pageItems={list.items}
        page={list.page}
        pageSize={list.pageSize}
        totalPages={list.totalPages}
        totalItems={list.total}
        startIndex={list.startIndex}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRequestDelete={setDeleteConfirmId}
      />

      <ConfirmModal
        isOpen={deleteConfirmId !== null}
        title="Eliminar cliente"
        message="¿Eliminar este cliente? Esta acción no se puede deshacer."
        danger
        loading={saving}
        onConfirm={() => deleteConfirmId && handleDelete(deleteConfirmId)}
        onClose={() => setDeleteConfirmId(null)}
      />
    </PageShell>
  );
};
